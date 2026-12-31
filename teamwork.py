"""People working together on one cloud project (web version).

A project stays in its owner's folder. The owner makes an invite link; a signed-in person who opens it becomes a member of
that project, nothing else of the owner. An editor can open and change it, a viewer can open and copy it. Everything about
people, links, Confidential and deleting is the owner's alone. Files (DATA is the data folder, ids are hex):
  users/<owner>/team/<project>.json   {"members": {uid: {"name", "since", "role"}}, "invites": {hash: {"created", "expires", "role"}}}
                                      a member or link from before there were roles has none: that is an editor
  users/<member>/joined/<project>.json {"owner": uid}      only a pointer: access is always decided by the owner's file
  invites/<hash>.json                 {"owner", "project"}   the link itself is never stored, only its SHA-256
"""
import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time

PID, UID = re.compile(r"[a-f0-9]{12}"), re.compile(r"[a-f0-9]{32}")
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
LIMITS = {"members": 20, "invites": 5, "days": 7, "joined": 100}
ROLES = ("editor", "viewer")
lock = threading.RLock()


def _load(path):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def _save(path, d):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{secrets.token_hex(4)}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    os.replace(tmp, path)


def _drop(path):
    try:
        os.remove(path)
    except OSError:
        pass


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Team:
    def __init__(self, data):
        self.data = data

    def _user(self, uid, *parts):
        if not UID.fullmatch(uid or ""):
            raise ValueError("Bad user id")
        return os.path.join(self.data, "users", uid, *parts)

    def _file(self, owner, pid):
        return self._user(owner, "team", pid + ".json")

    def _pointer(self, uid, pid):
        return self._user(uid, "joined", pid + ".json")

    def project_file(self, uid, pid):
        return self._user(uid, "projects", pid + ".json")

    def team(self, owner, pid):
        d = _load(self._file(owner, pid)) or {}
        now = time.time()
        return {"members": dict(d.get("members") or {}), "invites": {h: v for h, v in (d.get("invites") or {}).items() if v.get("expires", 0) > now}}

    def owner_of(self, uid, pid):
        """The owner of a project this person may open: the person, the owner who lets them in, or None."""
        if not UID.fullmatch(uid or "") or not PID.fullmatch(pid or ""):
            return None
        if os.path.exists(self.project_file(uid, pid)):
            return uid
        owner = (_load(self._pointer(uid, pid)) or {}).get("owner")
        if not isinstance(owner, str) or not UID.fullmatch(owner) or owner == uid:
            return None
        return owner if uid in self.team(owner, pid)["members"] and os.path.exists(self.project_file(owner, pid)) else None

    @staticmethod
    def _role(entry):
        """editor, viewer; a role that is not known gives the least."""
        role = (entry or {}).get("role", "editor")
        return role if role in ROLES else "viewer"

    def role_of(self, uid, pid):
        """owner, editor, viewer, or None when this person has no way in. The owner's file decides, nothing the person sends."""
        owner = self.owner_of(uid, pid)
        if owner is None or owner == uid:
            return None if owner is None else "owner"
        return self._role(self.team(owner, pid)["members"].get(uid))

    def joined(self, uid):
        folder = self._user(uid, "joined")
        out = []
        for fn in os.listdir(folder) if os.path.isdir(folder) else []:
            pid = fn[:-5]
            if fn.endswith(".json") and PID.fullmatch(pid):
                owner = self.owner_of(uid, pid)
                if owner and owner != uid:
                    out.append((pid, owner))
        return out

    def invite(self, owner, pid, role="editor", owner_name=""):
        if role not in ROLES:
            raise ValueError("Unknown role.")
        with lock:
            d = self.team(owner, pid)
            if len(d["invites"]) >= LIMITS["invites"]:
                raise ValueError("There are already 5 open invite links. Stop them first.")
            token, now = secrets.token_urlsafe(32), time.time()
            h, ends = _hash(token), now + LIMITS["days"] * 86400
            d["invites"][h] = {"created": now, "expires": ends, "role": role, "by": str(owner_name or "")[:60]}
            _save(self._file(owner, pid), d)
            _save(os.path.join(self.data, "invites", h + ".json"), {"owner": owner, "project": pid, "expires": ends})
        return token, ends

    def stop_invites(self, owner, pid):
        with lock:
            d = _load(self._file(owner, pid)) or {}
            self._end_links(d, d.get("invites") or {})
            d["invites"] = {}
            _save(self._file(owner, pid), d)

    def _end_links(self, d, hashes):
        for h in list(hashes):
            (d.get("invites") or {}).pop(h, None)
            if re.fullmatch(r"[a-f0-9]{64}", h):
                _drop(os.path.join(self.data, "invites", h + ".json"))

    def look(self, uid, token):
        """What a link leads to, before joining: whose project it is, the role, and whether the person is in already."""
        with lock:
            hit = self.find(token)
            if not hit:
                raise LookupError("This invite link has ended. Ask for a new one.")
            owner, pid = hit
            link = self.team(owner, pid)["invites"][_hash(token)]
            return {"id": pid, "owner": owner, "by": link.get("by") or "", "role": self._role(link), "mine": self.role_of(uid, pid)}

    def set_role(self, owner, pid, uid, role):
        """The owner changes what a member may do. Less than before also ends the open links that give more: they would be a way back."""
        if role not in ROLES:
            raise ValueError("Unknown role.")
        with lock:
            d = self.team(owner, pid)
            m = d["members"].get(uid)
            if m is None:
                return None
            m["role"], ended = role, []
            if role == "viewer":
                ended = [h for h, v in d["invites"].items() if self._role(v) == "editor"]
                self._end_links(d, ended)
            _save(self._file(owner, pid), d)
            return len(ended)

    def find(self, token):
        """(owner, project) of a live invite link, or None."""
        if not isinstance(token, str) or not TOKEN.fullmatch(token):
            return None
        h = _hash(token)
        path = os.path.join(self.data, "invites", h + ".json")
        d = _load(path)
        if not d:
            return None
        owner, pid = d.get("owner"), d.get("project")
        if not UID.fullmatch(owner or "") or not PID.fullmatch(pid or "") or h not in self.team(owner, pid)["invites"] or not os.path.exists(self.project_file(owner, pid)):
            _drop(path)
            return None
        return owner, pid

    def join(self, uid, name, token):
        with lock:
            hit = self.find(token)
            if not hit:
                raise LookupError("This invite link has ended. Ask for a new one.")
            owner, pid = hit
            if owner == uid:
                return pid
            d = self.team(owner, pid)
            role = self._role(d["invites"][_hash(token)])
            if uid in d["members"] and role == "editor" and self._role(d["members"][uid]) == "viewer":      # a stronger link lifts a viewer; a weaker one takes nothing away
                d["members"][uid]["role"] = role
                _save(self._file(owner, pid), d)
            if uid not in d["members"]:
                if len(d["members"]) >= LIMITS["members"]:
                    raise ValueError("This project already has 20 people.")
                if len(self.joined(uid)) >= LIMITS["joined"]:
                    raise ValueError("You already take part in 100 projects of others.")
                d["members"][uid] = {"name": str(name or "Colleague")[:60], "since": time.time(), "role": role}
                _save(self._file(owner, pid), d)
            _save(self._pointer(uid, pid), {"owner": owner})
            return pid

    def remove(self, owner, pid, uid, links=False):
        """Take a person out. links=True (the owner removes somebody): every open invite link ends too, so an old link is no way back in."""
        with lock:
            d = self.team(owner, pid)
            found = d["members"].pop(uid, None) is not None
            if found:
                if links:
                    self._end_links(d, d["invites"])
                _save(self._file(owner, pid), d)
            if UID.fullmatch(uid or ""):
                _drop(self._pointer(uid, pid))
            return found

    def end(self, owner, pid):
        """The project is gone or confidential: nobody else keeps a way in."""
        with lock:
            if not os.path.exists(self._file(owner, pid)):
                return
            for uid in self.team(owner, pid)["members"]:
                if UID.fullmatch(uid):
                    _drop(self._pointer(uid, pid))
            self.stop_invites(owner, pid)
            _drop(self._file(owner, pid))

    def forget_user(self, uid):
        """An account is deleted: out of every team, and the person's own teams end."""
        with lock:
            for pid, owner in self.joined(uid):
                self.remove(owner, pid, uid)
            folder = self._user(uid, "team")
            for fn in os.listdir(folder) if os.path.isdir(folder) else []:
                if PID.fullmatch(fn[:-5]):
                    self.end(uid, fn[:-5])
            shutil.rmtree(folder, ignore_errors=True)
