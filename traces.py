"""Who wrote what in a shared cloud project, so that a person's name can be taken out of other people's projects when they delete their
account. Kept beside the owner's projects and never sent to a browser:
  users/<owner>/authors/<project>.json   {"people": {uid: [names used]}, "items": {comment or answer id: uid}, "saves": {version: uid}}
"""
import json
import os
import re

GONE = "Former member"           # what stands in the place of the name; the page translates it
PID, UID = re.compile(r"[a-f0-9]{12}"), re.compile(r"[a-f0-9]{32}")


def _file(data, owner, pid):
    return os.path.join(data, "users", owner, "authors", pid + ".json")


def _load(path):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    d = d if isinstance(d, dict) else {}
    return {k: d.get(k) if isinstance(d.get(k), dict) else {} for k in ("people", "items", "saves")}


def _save(path, d):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".tmp", "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    os.replace(path + ".tmp", path)


def note(data, owner, pid, uid, names, items=(), version=None):
    """uid saved this version, and wrote these comments."""
    path = _file(data, owner, pid)
    d = _load(path)
    known = d["people"].setdefault(uid, [])
    known += [n for n in dict.fromkeys(names) if n and n not in known]
    d["items"].update({i: uid for i in items})
    if version is not None:
        d["saves"][str(version)] = uid
        for old in sorted(d["saves"], key=int)[:-60]:         # more than the versions that are kept
            del d["saves"][old]
    _save(path, d)


def copy(data, owner, pid, to_owner, to_pid):
    """A copy of a project holds the comments of the same people."""
    d = _load(_file(data, owner, pid))
    if d["people"]:
        _save(_file(data, to_owner, to_pid), {**d, "saves": {}})


def _shared_files(data, owner, pid):
    base = os.path.join(data, "users", owner)
    out = [os.path.join(base, "projects", pid + ".json")]
    for folder, start in ((os.path.join(base, "history", pid), ""), (os.path.join(base, "trash"), pid + "-")):
        out += [os.path.join(folder, f) for f in os.listdir(folder) if f.startswith(start) and f.endswith(".json")] if os.path.isdir(folder) else []
    return [p for p in out if os.path.isfile(p)]


def places(data, uid, also=()):
    """[(owner, project)] of other people where this person wrote or saved something. also: projects known from elsewhere."""
    found, users = set(also), os.path.join(data, "users")
    for owner in os.listdir(users) if os.path.isdir(users) else []:
        folder = os.path.join(users, owner, "authors")
        if owner == uid or not UID.fullmatch(owner) or not os.path.isdir(folder):
            continue
        for fn in os.listdir(folder):
            if PID.fullmatch(fn[:-5]) and uid in _load(os.path.join(folder, fn))["people"]:
                found.add((owner, fn[:-5]))
    return sorted((o, p) for o, p in found if o != uid)


def forget(data, uid, where, names=(), changed=lambda path: None):
    """Takes the person's name out of these projects, their earlier versions and the trash. What they wrote stays."""
    for owner, pid in where:
        path = _file(data, owner, pid)
        d = _load(path)
        mine = {n[:k] for n in (*d["people"].get(uid, []), *names) if n for k in (40, 80)}

        def is_mine(name, by_id):        # from before this was noted, only the name tells
            return name in mine and (by_id in (None, "", uid) or name not in d["people"].get(by_id, []))
        for file in _shared_files(data, owner, pid):
            with open(file, encoding="utf-8") as f:
                doc = json.load(f)
            hit = False
            saver = d["saves"].get(str(doc.get("version")))
            for k in ("by", "restored_by"):
                if doc.get(k) and is_mine(doc[k], saver):
                    doc[k], hit = GONE, True
            comments = (doc.get("project") or {}).get("comments")
            for c in comments if isinstance(comments, list) else []:
                for x in (c, *(c.get("replies") or [])) if isinstance(c, dict) else ():
                    if isinstance(x, dict) and x.get("by") and is_mine(x["by"], d["items"].get(x.get("id"))):
                        x["by"], hit = GONE, True
            if hit:
                with open(file + ".tmp", "w", encoding="utf-8") as f:
                    json.dump(doc, f, ensure_ascii=False)
                os.replace(file + ".tmp", file)
                changed(file)
        if d["people"].pop(uid, None) is not None or uid in d["items"].values() or uid in d["saves"].values():
            for k in ("items", "saves"):
                d[k] = {i: "" if u == uid else u for i, u in d[k].items()}
            _save(path, d)
