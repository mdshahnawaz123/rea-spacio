"""Working together on a cloud project: an invite link gives one person one project; nothing else opens, and it can be taken back."""
import json
import os
import urllib.error
import urllib.request

import server
from tests.test_hosted import HostedTests as Base, USERS, CREDITS

USERS["tok-cat"], CREDITS["c" * 32] = "c" * 32, 5


class TeamTests(Base):
    def call(self, who, method, path, body=None):
        r = urllib.request.Request(self.origin + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json", "Cookie": f"{server.SESSION_COOKIE}=tok-{who}", "Origin": self.origin})
        try:
            with urllib.request.urlopen(r, timeout=10) as res:
                return res.status, json.loads(res.read() or b"{}")
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def project(self, who="ana", **more):
        code, d = self.call(who, "POST", "/api/projects", {"project": {"name": "Tower", "alternatives": [], **more}})
        self.assertEqual(code, 201)
        return d["id"]

    def invited(self, pid):
        code, d = self.call("ana", "POST", f"/api/projects/{pid}/team/invite", {})
        self.assertEqual(code, 201, d)
        return d["url"].split("join=")[1]

    def test_invite_join_edit_leave(self):
        pid, other = self.project(), self.project()
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 404)
        code, d = self.call("ben", "POST", "/api/join", {"token": self.invited(pid)})
        self.assertEqual((code, d["id"]), (200, pid))
        code, doc = self.call("ben", "GET", f"/api/projects/{pid}")
        self.assertEqual((code, doc["project"]["name"]), (200, "Tower"))
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{other}")[0], 404)                       # only this project
        self.assertEqual(self.call("ben", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {**doc["project"], "name": "Tower B"}, "client_name": "Ana"})[0], 200)
        code, doc = self.call("ana", "GET", f"/api/projects/{pid}")
        self.assertEqual((doc["project"]["name"], doc["by"]), ("Tower B", "x"))                                # the name of the account, not the name sent
        self.assertFalse(os.path.exists(os.path.join(server.DATA, "users", "b" * 32, "projects", pid + ".json")))   # one file, at the owner
        self.assertTrue(os.listdir(os.path.join(server.DATA, "users", "a" * 32, "history", pid)))
        self.assertEqual([(p["id"], p.get("shared")) for p in self.call("ben", "GET", "/api/projects")[1] if p["id"] == pid], [(pid, True)])
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}/history")[0], 200)
        # what a member may not do
        self.assertEqual(self.call("ben", "DELETE", f"/api/projects/{pid}")[0], 403)
        for what in ("invite", "stop", "remove"):
            self.assertEqual(self.call("ben", "POST", f"/api/projects/{pid}/team/{what}", {"id": "b" * 32})[0], 403)
        self.assertEqual(self.call("ben", "POST", "/api/shares", {"project_id": pid, "pages": ["<svg/>"]})[0], 403)
        t = self.call("ben", "GET", f"/api/projects/{pid}/team")[1]
        self.assertEqual((t["owner"], t["links"], t["members"][0]["you"]), (False, None, True))
        self.assertEqual(self.call("ben", "POST", f"/api/projects/{pid}/team/leave", {})[0], 200)
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 404)

    def test_taken_back_at_once(self):
        pid = self.project()
        token = self.invited(pid)
        for who in ("ben", "cat"):
            self.assertEqual(self.call(who, "POST", "/api/join", {"token": token})[0], 200)
        self.assertNotIn("a" * 32, json.dumps(self.call("ben", "GET", f"/api/projects/{pid}/team")[1]))          # ids of others are not shown
        self.assertNotIn("c" * 32, json.dumps(self.call("ben", "GET", f"/api/projects/{pid}/team")[1]))
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/remove", {"id": "b" * 32})[0], 200)
        for m, p, b in (("GET", "", None), ("PUT", "", {"force": True, "project": {}}), ("GET", "/version", None), ("POST", "/presence", {"client": "x"}), ("POST", "/duplicate", {}), ("POST", "/restore", {"version": 1, "force": True}), ("GET", "/concept-package", None)):
            self.assertIn(self.call("ben", m, f"/api/projects/{pid}{p}", b)[0], (404, 403), p)
        self.assertNotIn("Tower", json.dumps(self.call("ben", "GET", f"/api/projects/{pid}/history")[1]))
        self.assertEqual(self.call("cat", "GET", f"/api/projects/{pid}")[0], 200)
        self.call("ana", "POST", f"/api/projects/{pid}/team/stop", {})
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": token})[0], 404)
        # a pointer written by hand opens nothing: the owner's list decides
        os.makedirs(os.path.join(server.DATA, "users", "b" * 32, "joined"), exist_ok=True)
        with open(os.path.join(server.DATA, "users", "b" * 32, "joined", pid + ".json"), "w") as f:
            json.dump({"owner": "a" * 32}, f)
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 404)

    def test_confidential_and_deleted_projects_close(self):
        pid = self.project()
        token = self.invited(pid)
        self.call("ben", "POST", "/api/join", {"token": token})
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {"name": "Tower", "confidential": True}})[0], 200)
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 404)
        self.assertEqual(self.call("cat", "POST", "/api/join", {"token": token})[0], 404)
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/invite", {})[0], 403)
        two = self.project()
        self.call("ben", "POST", "/api/join", {"token": self.invited(two)})
        self.call("ana", "DELETE", f"/api/projects/{two}")
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{two}")[0], 404)

    def test_bad_links_and_account_deletion(self):
        for bad in (None, "", 5, "x", "../" * 14 + "a", "A" * 43, ["a"]):
            self.assertEqual(self.call("ben", "POST", "/api/join", {"token": bad})[0], 404, bad)
        pid = self.project()
        token = self.invited(pid)
        self.assertNotIn(token, "".join(open(os.path.join(d, f), errors="ignore").read() for d, _s, fs in os.walk(server.DATA) for f in fs))   # the link is not kept
        self.call("ben", "POST", "/api/join", {"token": token})
        server._team().forget_user("b" * 32)
        self.assertEqual(server._team().team("a" * 32, pid)["members"], {})
        for _ in range(4):
            self.invited(pid)
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/invite", {})[0], 409)

    def test_who_is_here(self):
        pid = self.project()
        self.call("ben", "POST", "/api/join", {"token": self.invited(pid)})
        self.call("ana", "POST", f"/api/projects/{pid}/presence", {"client": "p1", "sel": "m1", "alt": "a"})
        code, people = self.call("ben", "POST", f"/api/projects/{pid}/presence", {"client": "p2", "name": "Fake name"})
        self.assertEqual({(p["client"], p["name"], p["sel"]) for p in people}, {("p1", "x", "m1"), ("p2", "x", None)})


del Base
