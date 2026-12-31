"""Phase 4: owner, editor and viewer. The server decides, from the owner's file; nothing the browser sends changes it."""
import json
import os
import re
import threading
import urllib.parse
import urllib.request

import server
from tests.test_hosted import HostedTests
from tests.test_teamwork import TeamTests as Team

PAGE, NOREDIR = HostedTests.PAGE, HostedTests.req
del HostedTests
A, B, C = "a" * 32, "b" * 32, "c" * 32


class Roles(Team):
    locals().update({n: None for n in dir(Team) if n.startswith("test_")})
    raw = NOREDIR

    def link(self, pid, role="editor", who="ana"):
        code, d = self.call(who, "POST", f"/api/projects/{pid}/team/invite", {"role": role})
        return d["url"].split("join=")[1] if code == 201 else code

    def with_people(self, **roles):
        pid = self.project()
        for who, role in roles.items():
            self.assertEqual(self.call(who, "POST", "/api/join", {"token": self.link(pid, role)})[0], 200)
        return pid

    def role(self, who, pid):
        return self.call(who, "GET", f"/api/projects/{pid}/version")[1].get("role")

    def put(self, who, pid, base=1, **more):
        return self.call(who, "PUT", f"/api/projects/{pid}", {"base_version": base, "project": {"name": "Changed"}, **more})

    # every address that changes something, tried by every role: what the owner decision says, in one table
    def test_who_may_do_what(self):
        may = {
            "look": ("GET", "", None, {"owner", "editor", "viewer"}), "copy": ("POST", "/duplicate", {}, {"owner", "editor", "viewer"}),
            "be seen": ("POST", "/presence", {"client": "p1"}, {"owner", "editor", "viewer"}), "see people": ("GET", "/team", None, {"owner", "editor", "viewer"}),
            "save": ("PUT", "", {"base_version": 1, "project": {"name": "Changed"}}, {"owner", "editor"}), "save by force": ("PUT", "", {"force": True, "project": {"name": "Changed"}}, {"owner", "editor"}),
            "restore": ("POST", "/restore", {"version": 1, "base_version": 1}, {"owner", "editor"}), "restore by force": ("POST", "/restore", {"version": 1, "force": True}, {"owner", "editor"}),
            "confidential": ("PUT", "", {"base_version": 1, "project": {"name": "Tower", "confidential": True}}, {"owner"}), "invite": ("POST", "/team/invite", {"role": "viewer"}, {"owner"}),
            "stop links": ("POST", "/team/stop", {}, {"owner"}), "remove": ("POST", "/team/remove", {"id": C}, {"owner"}), "give a role": ("POST", "/team/role", {"id": C, "role": "editor"}, {"owner"}), "delete": ("DELETE", "", None, {"owner"}),
        }
        for what, (method, path, body, allowed) in may.items():
            for role in ("owner", "editor", "viewer"):
                server._rate.clear()
                pid = self.with_people(ben=role if role != "owner" else "editor", cat="viewer")
                who = "ana" if role == "owner" else "ben"
                code, d = self.call(who, method, f"/api/projects/{pid}{path}", body)
                with self.subTest(what=what, role=role):
                    if role in allowed:
                        self.assertIn(code, (200, 201), d)
                    else:
                        self.assertEqual(code, 403, d)
                        self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}")[1]["version"], 1, "nothing was changed")
                        self.assertEqual(self.role("cat", pid), "viewer")

    def test_client_links_are_the_owners(self):
        pid = self.with_people(ben="editor", cat="viewer")
        for who in ("ben", "cat"):
            self.assertEqual(self.call(who, "POST", "/api/shares", {"project_id": pid, "title": "T", "pages": [PAGE], "request_id": "press-0001"})[0], 403)
        self.assertEqual(self.call("ana", "POST", "/api/shares", {"project_id": pid, "title": "T", "pages": [PAGE], "request_id": "press-0001"})[0], 201)

    def test_a_role_cannot_be_sent_by_the_browser(self):
        pid = self.project()
        token = self.link(pid, "viewer")
        self.call("ben", "POST", "/api/join", {"token": token, "role": "owner", "name": "Ana"})
        self.assertEqual(self.role("ben", pid), "viewer")
        code, d = self.put("ben", pid, role="owner", owner=B, client_name="Ana")
        self.assertEqual((code, d["code"]), (403, "read_only"))
        self.assertEqual(self.link(pid, "owner"), 409, "a link never makes somebody the owner")
        self.assertEqual(self.link(pid, ["editor"]), 409)
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/role", {"id": B, "role": "owner"})[0], 409)

    def test_changing_a_role(self):
        pid = self.with_people(ben="editor", cat="viewer")
        old_edit, old_view = self.link(pid, "editor"), self.link(pid, "viewer")
        code, d = self.call("ana", "POST", f"/api/projects/{pid}/team/role", {"id": B, "role": "viewer"})
        self.assertEqual((code, d["links_stopped"]), (200, 2), "the open links for editing end: they would be the way back")
        self.assertEqual((self.role("ben", pid), self.put("ben", pid)[0]), ("viewer", 403))
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": old_edit})[0], 404)
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": old_view})[0], 200)
        self.assertEqual(self.role("ben", pid), "viewer")
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/role", {"id": C, "role": "editor"})[0], 200)
        self.assertEqual((self.role("cat", pid), self.put("cat", pid)[0]), ("editor", 200))
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/role", {"id": "d" * 32, "role": "editor"})[0], 404)

    def test_links_and_people_who_are_in_already(self):
        pid = self.with_people(ben="viewer", cat="editor")
        view, edit = self.link(pid, "viewer"), self.link(pid, "editor")
        self.call("cat", "POST", "/api/join", {"token": view})
        self.assertEqual(self.role("cat", pid), "editor", "a weaker link takes nothing away")
        self.call("ben", "POST", "/api/join", {"token": edit})
        self.assertEqual(self.role("ben", pid), "editor", "a link for editing gives editing")
        self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}/team")[1]["link_roles"], {"editor": 2, "viewer": 2})
        t = self.call("ben", "GET", f"/api/projects/{pid}/team")[1]
        self.assertEqual((t["links"], t["link_roles"], t["role"]), (None, None, "editor"))

    def test_removed_with_all_links(self):
        pid = self.with_people(ben="viewer")
        links = [self.link(pid, r) for r in ("viewer", "editor")]
        self.call("ana", "POST", f"/api/projects/{pid}/team/remove", {"id": B})
        for t in links:
            self.assertEqual(self.call("ben", "POST", "/api/join", {"token": t})[0], 404)
        self.assertIsNone(self.role("ben", pid))

    def test_teams_from_before_there_were_roles(self):
        pid = self.with_people(ben="editor")
        f = os.path.join(server.DATA, "users", A, "team", pid + ".json")
        with open(f) as fh:
            d = json.load(fh)
        token = self.link(pid)
        with open(f) as fh:
            d = json.load(fh)
        for x in [*d["members"].values(), *d["invites"].values()]:
            x.pop("role", None)
        with open(f, "w") as fh:
            json.dump(d, fh)
        self.assertEqual((self.role("ben", pid), self.put("ben", pid)[0]), ("editor", 200), "people who could work go on working")
        self.assertEqual(self.call("cat", "POST", "/api/join", {"token": token})[0], 200)
        self.assertEqual(self.role("cat", pid), "editor")
        with open(f) as fh:
            d = json.load(fh)
        d["members"][B]["role"] = "superuser"
        with open(f, "w") as fh:
            json.dump(d, fh)
        self.assertEqual((self.role("ben", pid), self.put("ben", pid, 2)[0]), ("viewer", 403), "a role nobody knows gives the least")

    def test_looking_at_a_link_first(self):
        pid = self.project()
        token = self.link(pid, "viewer")
        code, d = self.call("ben", "POST", "/api/join", {"token": token, "look": True})
        self.assertEqual((code, d["name"], d["by"], d["role"], d["mine"]), (200, "Tower", "x", "viewer", None))
        self.assertIsNone(self.role("ben", pid), "looking does not join")
        self.assertNotIn(A, json.dumps(d))
        self.assertEqual(self.call("ana", "POST", "/api/join", {"token": token, "look": True})[1]["mine"], "owner")
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": "A" * 43, "look": True})[0], 404)

    def test_the_project_list_says_the_role(self):
        pid = self.with_people(ben="viewer")
        self.assertEqual([p["role"] for p in self.call("ben", "GET", "/api/projects")[1] if p["id"] == pid], ["viewer"])

    def test_c08_versions_stay_in_the_owners_folder(self):
        pid = self.with_people(ben="editor")
        self.put("ben", pid)
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 2, "project": {"name": "Secret", "confidential": True}})[0], 200)
        mine = [os.path.join(d, f) for d, _s, fs in os.walk(os.path.join(server.DATA, "users", B)) for f in fs]
        self.assertFalse([f for f in mine if pid in f], "nothing of the project lies in the member's folder")
        self.assertEqual(len(os.listdir(os.path.join(server.DATA, "users", A, "history", pid))), 3)

    def test_two_requests_while_the_role_changes(self):
        """Saves that race with the owner's change: after the answer to the owner, none of them gets through any more."""
        pid = self.with_people(ben="editor")
        stop, late = threading.Event(), []

        def write():
            while not stop.is_set():
                code = self.call("ben", "PUT", f"/api/projects/{pid}", {"force": True, "project": {"name": "Ben"}})[0]
                late.append(code)
        t = threading.Thread(target=write)
        t.start()
        self.call("ana", "POST", f"/api/projects/{pid}/team/role", {"id": B, "role": "viewer"})
        after = self.call("ana", "GET", f"/api/projects/{pid}/version")[1]["version"]
        for _ in range(8):
            self.call("ben", "GET", f"/api/projects/{pid}")
        stop.set()
        t.join()
        self.assertLessEqual(self.call("ana", "GET", f"/api/projects/{pid}/version")[1]["version"], after + 1)
        self.assertEqual(late[-1], 403)

    # ---------------------------------------------------------------- C14
    def test_c14_the_link_never_reaches_the_sign_in_page(self):
        pid = self.project()
        token = self.link(pid)
        code, _, h = self.raw("GET", f"/?join={token}", follow=False)
        to = h["Location"]
        self.assertEqual(code, 303)
        self.assertNotIn(token, urllib.parse.unquote(to))
        ref = re.search(r"/\?invited=([A-Za-z0-9_-]+)$", urllib.parse.unquote(to)).group(1)
        code, _, h = self.raw("GET", f"/?invited={ref}", token="tok-ben", follow=False)
        self.assertEqual((code, h["Location"]), (303, f"/?join={token}"))
        code, _, h = self.raw("GET", f"/?invited={ref}", token="tok-cat", follow=False)
        self.assertEqual(h["Location"], "/?join=ended", "the number works once")
        for bad in ("x", "../a", "A" * 44):
            to = urllib.parse.unquote(self.raw("GET", "/?" + urllib.parse.urlencode({"join": bad}), follow=False)[2]["Location"])
            self.assertTrue(to.endswith("/"), to)
        self.assertIn("p=abc", urllib.parse.unquote(self.raw("GET", "/app.html?p=abc", follow=False)[2]["Location"]))

    def test_c14_the_number_ends_by_itself(self):
        token = self.link(self.project())
        to = urllib.parse.unquote(self.raw("GET", f"/?join={token}", follow=False)[2]["Location"])
        ref = to.split("invited=")[1]
        server._invite_refs[ref] = (token, 1)
        self.assertEqual(self.raw("GET", f"/?invited={ref}", token="tok-ben", follow=False)[2]["Location"], "/?join=ended")


del Team
