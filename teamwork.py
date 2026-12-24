"""People working together on one cloud project (web version).

A project stays in its owner's folder. The owner makes an invite link; a signed-in person who opens it becomes a member and
can open and change that project, nothing else of the owner. Files (DATA is the data folder, ids are hex):
  users/<owner>/team/<project>.json   {"members": {uid: {"name", "since"}}, "invites": {hash: {"created", "expires"}}}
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

    def invite(self, owner, pid):
        with lock:
            d = self.team(owner, pid)
            if len(d["invites"]) >= LIMITS["invites"]:
                raise ValueError("There are already 5 open invite links. Stop them first.")
            token, now = secrets.token_urlsafe(32), time.time()
            h, ends = _hash(token), now + LIMITS["days"] * 86400
            d["invites"][h] = {"created": now, "expires": ends}
            _save(self._file(owner, pid), d)
            _save(os.path.join(self.data, "invites", h + ".json"), {"owner": owner, "project": pid, "expires": ends})
        return token, ends

    def stop_invites(self, owner, pid):
        with lock:
            d = _load(self._file(owner, pid)) or {}
            for h in d.get("invites") or {}:
                if re.fullmatch(r"[a-f0-9]{64}", h):
                    _drop(os.path.join(self.data, "invites", h + ".json"))
            d["invites"] = {}
            _save(self._file(owner, pid), d)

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
            if uid not in d["members"]:
                if len(d["members"]) >= LIMITS["members"]:
                    raise ValueError("This project already has 20 people.")
                if len(self.joined(uid)) >= LIMITS["joined"]:
                    raise ValueError("You already take part in 100 projects of others.")
                d["members"][uid] = {"name": str(name or "Colleague")[:60], "since": time.time()}
                _save(self._file(owner, pid), d)
            _save(self._pointer(uid, pid), {"owner": owner})
            return pid

    def remove(self, owner, pid, uid):
        with lock:
            d = self.team(owner, pid)
            found = d["members"].pop(uid, None) is not None
            if found:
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
