"""Phase 6: what a deleted account leaves in Concept. Three people; the one who goes owned a shared project, worked in another person's
project and left it, and wrote comments. Afterwards nothing of the person can be read, on the disk or through the server."""
import io, json, os, sys, tempfile, threading, time, unittest, urllib.error, urllib.request, zipfile
from http.server import ThreadingHTTPServer
from unittest.mock import patch
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server
import traces
from tests.tools.account_stub import Account

KEY, ANA, BEN, CAN = "k" * 40, "a" * 32, "b" * 32, "c" * 32
PAGE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="1" y="5">Client report</text></svg>'


def comment(i, text, replies=()):
    return {"id": i, "alt": "a1", "mass": None, "at": [0, 0, 0], "text": text, "by": "forged", "when": "2026-12-30T10:00:00Z", "done": False, "replies": [{"id": r, "text": t, "by": "forged", "when": "2026-12-30T10:00:00Z"} for r, t in replies]}


class Deletion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.base = f"http://127.0.0.1:{self.http.server_port}"
        self.account = Account({"tok-ana": (ANA, "Ana Private"), "tok-ben": (BEN, "Ben"), "tok-can": (CAN, "Can")})
        p = patch.multiple(server, HOSTED=True, DATA=self.tmp, PUBLIC_ORIGIN=self.base, SERVICE_KEY=KEY, ACCOUNT_URL="https://account.example.com", ACCOUNT_INTERNAL_URL=self.account.serve())
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.http.shutdown)
        for d in (server._session_cache, server._rate, server._presence, server._twin_sessions):
            d.clear()
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def call(self, method, path, body=None, who="ana", **headers):
        h = {"Content-Type": "application/json", **({"Cookie": f"rea_session=tok-{who}"} if who else {}), **{k.replace("_", "-"): v for k, v in headers.items()}}
        req = urllib.request.Request(self.base + path, None if body is None else json.dumps(body).encode(), h, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                raw = r.read()
                return r.status, json.loads(raw) if raw[:1] in b"{[" and raw else raw
        except urllib.error.HTTPError as e:
            raw = e.read()
            return e.code, json.loads(raw) if raw[:1] == b"{" else raw

    def make(self, who, name, comments=()):
        return self.call("POST", "/api/projects", {"project": {"name": name, "comments": list(comments)}}, who)[1]["id"]

    def join(self, pid, owner, *people):
        for who in people:
            token = self.call("POST", f"/api/projects/{pid}/team/invite", {"role": "editor"}, owner)[1]["url"].split("join=")[1]
            self.assertEqual(self.call("POST", "/api/join", {"token": token}, who)[0], 200)

    def edit(self, pid, who, change):
        doc = self.call("GET", "/api/projects/" + pid, None, who)[1]
        change(doc["project"])
        code, r = self.call("PUT", "/api/projects/" + pid, {"project": doc["project"], "base_version": doc["version"], "client": who}, who)
        self.assertEqual(code, 200, r)

    def service(self, path, uid=ANA, key=KEY):
        return self.call("POST", path, {"user_id": uid}, None, X_Service_Key=key)

    def everything(self):
        out = {}
        for folder, _d, files in os.walk(self.tmp):
            for fn in files:
                with open(os.path.join(folder, fn), "rb") as f:
                    out[os.path.relpath(os.path.join(folder, fn), self.tmp)] = f.read().decode("utf-8", "replace")
        return out

    def scene(self):
        self.own = self.make("ana", "Ana's tower", [comment("o1", "mine")])
        self.join(self.own, "ana", "ben")
        self.gone = self.make("ana", "Thrown away")
        self.call("DELETE", "/api/projects/" + self.gone)
        self.link = self.call("POST", "/api/shares", {"title": "Offer", "pages": [PAGE], "project_id": self.own})[1]
        # Ben's project: Ana writes, answers, saves; then she leaves it
        self.bens = self.make("ben", "Ben's villa", [comment("b1", "from Ben")])
        self.join(self.bens, "ben", "ana", "can")
        self.edit(self.bens, "ana", lambda p: (p["comments"].append(comment("a1", "please check the stair")), p["comments"][0]["replies"].append({"id": "a2", "text": "agreed", "by": "", "when": "x"})))
        self.edit(self.bens, "can", lambda p: p["comments"].append(comment("c1", "from Can")))
        self.copied = self.call("POST", f"/api/projects/{self.bens}/duplicate", {}, "can")[1]["id"]
        self.call("POST", f"/api/projects/{self.bens}/presence", {"client": "x1"}, "ana")
        self.call("POST", f"/api/projects/{self.bens}/team/leave", {}, "ana")
        # and one of Ben's that Ana is still in, and one he has thrown away with her words in it
        self.still = self.make("ben", "Ben's office")
        self.join(self.still, "ben", "ana")
        self.edit(self.still, "ana", lambda p: p.update(comments=[comment("a3", "hello")]))
        self.trashed = self.make("ben", "Old idea")
        self.join(self.trashed, "ben", "ana")
        self.edit(self.trashed, "ana", lambda p: p.update(comments=[comment("a4", "no")]))
        self.call("DELETE", "/api/projects/" + self.trashed, None, "ben")

    def test_the_summary_counts_what_goes(self):
        self.scene()
        self.assertEqual(self.service("/internal/account-summary", key="wrong")[0], 401)
        self.assertEqual(self.service("/internal/account-summary", "../etc")[0], 400)
        code, r = self.service("/internal/account-summary")
        self.assertEqual((code, r["counts"]), (200, {"projects": 1, "trash": 1, "links": 1, "replies": 0, "elsewhere": 4}))
        self.assertEqual(r["shared"], [{"name": "Ana's tower", "people": 1}])

    def test_nothing_of_the_person_can_be_read_afterwards(self):
        self.scene()
        os.makedirs(os.path.join(self.tmp, "undo"), exist_ok=True)
        with open(os.path.join(self.tmp, "undo", ANA + "-req1.json"), "w") as f:
            f.write("{}")
        before = "".join(self.everything().values())
        self.assertIn("Ana Private", before)
        self.assertEqual(self.service("/internal/delete-user")[0], 200)
        for path, text in self.everything().items():
            for bad in (ANA, "Ana Private", "Ana's tower", "Offer"):
                self.assertNotIn(bad, path + text, path)
        # through the server: her sign-in, her link, her project for a colleague
        self.account.out.add("tok-ana")
        self.assertEqual(self.call("GET", "/api/projects")[0], 401, "also within the half minute in which sign-ins are remembered")
        self.assertEqual(self.call("GET", self.link["url"][len(self.base):], None, None)[0], 404)
        self.assertEqual(self.call("GET", "/api/projects/" + self.own, None, "ben")[0], 404)
        self.assertNotIn(self.own, json.dumps(self.call("GET", "/api/projects", None, "ben")[1]))
        # her words stay for the others, without her name; the words of the others keep theirs
        for who, pid in (("ben", self.bens), ("can", self.copied)):
            by = {c["id"]: c["by"] for c in self.call("GET", "/api/projects/" + pid, None, who)[1]["project"]["comments"]}
            self.assertEqual(by, {"b1": "Ben", "a1": "Former member", "c1": "Can"})
        doc = self.call("GET", "/api/projects/" + self.bens, None, "ben")[1]
        self.assertEqual((doc["project"]["comments"][0]["replies"][0]["by"], doc["project"]["comments"][1]["text"]), ("Former member", "please check the stair"))
        versions = self.call("GET", f"/api/projects/{self.bens}/history", None, "ben")[1]
        self.assertIn("Former member", {v["by"] for v in (versions if isinstance(versions, list) else versions["versions"])})
        self.assertEqual([m["name"] for m in self.call("GET", f"/api/projects/{self.still}/team", None, "ben")[1]["members"]], [])
        self.assertEqual(self.service("/internal/delete-user")[0], 200, "asked again: nothing to do")

    def test_a_page_that_is_still_open_does_not_bring_the_name_back(self):
        self.scene()
        open_page = self.call("GET", "/api/projects/" + self.still, None, "ben")[1]
        self.assertEqual(open_page["project"]["comments"][0]["by"], "Ana Private")
        self.service("/internal/delete-user")
        open_page["project"]["name"] = "Ben's office, changed"
        self.assertEqual(self.call("PUT", "/api/projects/" + self.still, {"project": open_page["project"], "base_version": open_page["version"]}, "ben")[0], 200)
        self.assertEqual(self.call("GET", "/api/projects/" + self.still, None, "ben")[1]["project"]["comments"][0]["by"], "Former member")
        self.assertNotIn("Ana Private", "".join(self.everything().values()))

    def test_somebody_with_the_same_name_keeps_it(self):
        self.account.people["tok-can"] = (CAN, "Ana Private")
        pid = self.make("ben", "P")
        self.join(pid, "ben", "ana", "can")
        self.edit(pid, "ana", lambda p: p.update(comments=[comment("a1", "one")]))
        self.edit(pid, "can", lambda p: p["comments"].append(comment("c1", "two")))
        self.service("/internal/delete-user")
        by = {c["id"]: c["by"] for c in self.call("GET", "/api/projects/" + pid, None, "ben")[1]["project"]["comments"]}
        self.assertEqual(by, {"a1": "Former member", "c1": "Ana Private"})

    def test_projects_from_before_authors_were_noted(self):
        pid = self.make("ben", "P")
        self.join(pid, "ben", "ana")
        self.edit(pid, "ana", lambda p: p.update(comments=[comment("a1", "one")]))
        os.remove(os.path.join(self.tmp, "users", BEN, "authors", pid + ".json"))
        self.service("/internal/delete-user")
        self.assertNotIn("Ana Private", "".join(self.everything().values()))

    def test_a_deletion_that_stops_half_way_is_said_and_can_be_finished(self):
        self.scene()
        with patch.object(server.shutil, "rmtree", side_effect=OSError("disk")):
            code, r = self.service("/internal/delete-user")
        self.assertEqual(code, 500)
        self.assertNotIn("disk", json.dumps(r))
        self.assertEqual(self.service("/internal/delete-user")[0], 200)
        self.assertNotIn(ANA, "".join(p + t for p, t in self.everything().items()))

    def test_the_copy_to_keep(self):
        self.scene()
        self.make("ana", "Ana's tower")                       # the same name twice
        code, raw = self.call("GET", "/api/account/copy.zip")
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            names = sorted(z.namelist())
            self.assertEqual(names, ["README.txt", "projects/Ana s tower (2).siteform.json", "projects/Ana s tower.siteform.json", "trash/Thrown away.siteform.json"])
            self.assertEqual(json.loads(z.read(names[-1]))["name"], "Thrown away")
            self.assertNotIn("Ben's villa", "".join(z.read(n).decode() for n in names))
        self.assertEqual(self.call("GET", "/api/account/copy.zip", None, None)[0], 401)
        self.assertEqual([self.call("GET", "/api/account/copy.zip")[0] for _ in range(3)][-1], 429)

    def test_author_notes_stay_small_and_private(self):
        pid = self.make("ben", "P")
        for v in range(70):
            traces.note(self.tmp, BEN, pid, BEN, ["Ben"], version=v)
        with open(os.path.join(self.tmp, "users", BEN, "authors", pid + ".json")) as f:
            self.assertEqual(len(json.load(f)["saves"]), 60)
        self.assertNotIn("authors", json.dumps(self.call("GET", "/api/projects/" + pid, None, "ben")[1]))
        self.assertEqual(self.call("GET", f"/users/{BEN}/authors/{pid}.json", None, "ben")[0], 404)


if __name__ == "__main__":
    unittest.main()
