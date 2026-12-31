"""P0 safety patch (30 Dec 2026): Confidential belongs to the owner, going back to an old version keeps it, taking a person out ends
the old invite links, and a live link costs a credit only when the link exists."""
import os
import urllib.error
import urllib.request
from unittest.mock import patch

import server
from tests.test_hosted import CREDITS, HostedTests
from tests.test_teamwork import TeamTests as Team

PAGE = HostedTests.PAGE
A, B = "a" * 32, "b" * 32
del HostedTests


class SafetyTests(Team):
    locals().update({n: None for n in dir(Team) if n.startswith("test_")})       # only the server and the helpers, their tests run in their own files

    def setUp(self):
        super().setUp()
        p = patch.dict(CREDITS, {A: 5, B: 5})
        p.start()
        self.addCleanup(p.stop)

    def joined(self, **more):
        pid = self.project(**more)
        self.token = self.invited(pid)
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": self.token})[0], 200)
        return pid

    def share(self, who, pid, token="", **k):
        return self.call(who, "POST", "/api/shares" + (f"/{token}" if token else ""), {"project_id": pid, "title": "T", "pages": [PAGE], "request_id": "press-0001", **k})

    def opens(self, url):
        try:
            return urllib.request.urlopen(url, timeout=10).status
        except urllib.error.HTTPError as e:
            return e.code

    # ---------------------------------------------------------------- C01
    def test_c01_a_member_cannot_change_confidential(self):
        pid = self.joined()
        url = self.share("ana", pid)[1]["url"]
        for force in (False, True):
            code, d = self.call("ben", "PUT", f"/api/projects/{pid}", {"base_version": 1, "force": force, "project": {"name": "Tower", "confidential": True}})
            self.assertEqual((code, d.get("code")), (403, "owner_only"))
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 200, "the member is still in")
        self.assertEqual(self.opens(url), 200, "the client's link still works")
        self.assertIsNone(self.call("ana", "GET", f"/api/projects/{pid}")[1]["project"].get("confidential"))
        self.assertEqual(self.call("ben", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {"name": "Tower B", "confidential": False}})[0], 200, "other work is saved")
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 2, "project": {"name": "Tower B", "confidential": True}})[0], 200, "the owner may")
        self.assertEqual((self.call("ben", "GET", f"/api/projects/{pid}")[0], self.opens(url)), (404, 404))

    def test_c01_overwriting_a_newer_save_does_not_open_a_confidential_project(self):
        pid = self.project(confidential=True)
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 1, "force": True, "project": {"name": "Old tab"}})[0], 200)
        self.assertIs(self.call("ana", "GET", f"/api/projects/{pid}")[1]["project"]["confidential"], True)
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 2, "project": {"name": "Old tab", "confidential": False}})[0], 200)
        self.assertIs(self.call("ana", "GET", f"/api/projects/{pid}")[1]["project"]["confidential"], False, "the owner's own switch works")

    def test_c01_c07_restore_keeps_what_belongs_to_the_owner(self):
        pid = self.project()                                                      # v1 open
        self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {"name": "Secret", "confidential": True}})      # v2 confidential
        code, d = self.call("ana", "POST", f"/api/projects/{pid}/restore", {"version": 1, "base_version": 2})
        self.assertEqual((code, d["project"]["name"], d["project"]["confidential"]), (200, "Tower", True))
        self.assertEqual((d["restored_by"], d["restored_from_version"]), ("x", 1))
        self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 3, "project": {"name": "Tower", "confidential": False}})       # v4 open again
        url = self.share("ana", pid)[1]["url"]
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": self.invited(pid)})[0], 200)
        # a member may go back to an open version: nobody is put out, no link ends. The version from the confidential time has its own test
        code, d = self.call("ben", "POST", f"/api/projects/{pid}/restore", {"version": 1, "base_version": 4, "client_name": "Somebody else"})
        self.assertEqual((code, d["project"]["name"], d["project"].get("confidential")), (200, "Tower", False))
        self.assertEqual(d["restored_by"], "x", "the name of the account, not the name sent")
        t = self.call("ana", "GET", f"/api/projects/{pid}/team")[1]
        self.assertEqual((len(t["members"]), t["links"], self.opens(url)), (1, 1, 200))
        rows = {v["version"]: v for v in self.call("ana", "GET", f"/api/projects/{pid}/history")[1]}
        self.assertEqual((rows[5]["restored_from"], rows[5]["by"]), (1, "x"))
        self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 5, "project": {"name": "Next"}})
        self.assertNotIn("restored_from_version", self.call("ana", "GET", f"/api/projects/{pid}")[1], "the next save is an ordinary one")

    def was_confidential(self):
        """v1 open, v2 and v3 confidential, v4 the owner opens it again; then ben is invited."""
        pid = self.project()
        for base, name, flag in ((1, "Secret A", True), (2, "Secret B", True), (3, "Released", False)):
            self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": base, "project": {"name": name, "confidential": flag}})[0], 200)
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": self.invited(pid)})[0], 200)
        return pid

    def test_confidential_versions_stay_with_the_owner(self):
        pid = self.was_confidential()
        code, seen = self.call("ben", "GET", f"/api/projects/{pid}/history")
        self.assertEqual((code, sorted(v["version"] for v in seen)), (200, [1, 4]), "the version that opened the project again is for everybody")
        self.assertNotIn("confidential", str(seen))
        for version in (2, 3, "2"):
            for more in ({"base_version": 4}, {"base_version": 1}, {"force": True}):
                code, d = self.call("ben", "POST", f"/api/projects/{pid}/restore", {"version": version, **more})
                self.assertEqual((code, d), (403, {"detail": "This version is from a confidential period. Only the owner can restore it.", "code": "confidential_version"}))
        self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}")[1]["version"], 4, "nothing was changed")
        self.assertEqual(self.call("ben", "POST", f"/api/projects/{pid}/restore", {"version": 1, "base_version": 4})[0], 200, "open versions can be brought back")

    def test_the_owner_lists_and_restores_confidential_versions(self):
        pid = self.was_confidential()
        rows = {v["version"]: v.get("confidential") for v in self.call("ana", "GET", f"/api/projects/{pid}/history")[1]}
        self.assertEqual(rows, {1: None, 2: True, 3: True, 4: None})
        code, d = self.call("ana", "POST", f"/api/projects/{pid}/restore", {"version": 2, "base_version": 4})
        self.assertEqual((code, d["project"]["name"], d["project"]["confidential"], d["version"]), (200, "Secret A", False, 5))
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[1]["project"]["name"], "Secret A", "brought back by the owner, so the members see it")
        self.assertEqual(sorted(v["version"] for v in self.call("ben", "GET", f"/api/projects/{pid}/history")[1]), [1, 4, 5], "the old versions stay hidden")

    def test_c01_the_role_is_told(self):
        pid = self.joined()
        self.assertEqual([self.call(w, "GET", f"/api/projects/{pid}/version")[1]["role"] for w in ("ana", "ben")], ["owner", "editor"])

    # ---------------------------------------------------------------- C02
    def test_c02_taking_a_person_out_ends_the_old_links(self):
        pid = self.joined()
        second = self.invited(pid)
        self.assertEqual(self.call("cat", "POST", "/api/join", {"token": self.token})[0], 200)
        self.assertEqual(self.call("ana", "POST", f"/api/projects/{pid}/team/remove", {"id": B}), (200, {"ok": True, "links_stopped": 2}))
        for t in (self.token, second):
            self.assertEqual(self.call("ben", "POST", "/api/join", {"token": t})[0], 404)
        self.assertEqual(self.call("ben", "GET", f"/api/projects/{pid}")[0], 404)
        self.assertEqual(self.call("cat", "GET", f"/api/projects/{pid}")[0], 200, "the others stay")
        self.assertFalse(os.listdir(os.path.join(server.DATA, "invites")))
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": self.invited(pid)})[0], 200, "the owner can invite again")
        # leaving by oneself does not end the links other people are waiting to use
        third = self.invited(pid)
        self.call("ben", "POST", f"/api/projects/{pid}/team/leave", {})
        self.assertEqual(self.call("ben", "POST", "/api/join", {"token": third})[0], 200)

    # ---------------------------------------------------------------- C03, C04
    def test_c03_c04_no_credit_without_a_link(self):
        pid = self.joined()
        self.assertEqual(self.share("ben", pid)[0], 403)
        self.assertEqual(self.share("ana", "lb0123456789")[0], 404)
        self.assertEqual(self.share("ana", pid, pages=["<script/>"])[0], 400)
        self.assertEqual(self.share("ana", self.project(confidential=True))[0], 403)
        with patch.object(server, "_share_write", side_effect=OSError("disk full")):
            self.assertEqual(self.share("ana", pid)[0], 500)
        with patch.dict(server.SHARE_LIMITS, {"active": 0}):
            self.assertEqual(self.share("ana", pid)[0], 409)
        self.assertEqual((CREDITS[A], CREDITS[B]), (5, 5))
        self.assertEqual(self.call("ana", "GET", "/api/shares")[1]["shares"], [])

    def test_c04_one_credit_for_one_link(self):
        pid = self.project()
        code, d = self.share("ana", pid)
        self.assertEqual((code, d["credit"]["credits"], CREDITS[A]), (201, 4, 4))
        code, again = self.share("ana", pid)                                     # the same press, its answer got lost
        self.assertEqual((code, again["token"], again["credit"]["credits"], CREDITS[A]), (200, d["token"], 4, 4))
        code, new = self.share("ana", pid, d["token"], request_id="press-0002", pages=[PAGE, PAGE])
        self.assertEqual((code, new["pages"], CREDITS[A]), (200, 2, 3))
        self.assertEqual(sorted(os.listdir(os.path.join(server.DATA, "shares"))), [d["token"], d["token"] + ".json"])

    def test_c04_refused_or_unreachable_account_leaves_everything_as_it_was(self):
        pid = self.project()
        d = self.share("ana", pid)[1]
        other = self.project()
        CREDITS[A] = 0
        code, no = self.share("ana", other, request_id="press-0003")
        self.assertEqual((code, no["message"]), (402, "used up"))
        self.assertIn("subscribe_url", no)
        self.assertEqual(self.share("ana", pid, d["token"], request_id="press-0004", pages=[PAGE, PAGE])[0], 402)
        CREDITS[A] = 5
        with patch.object(server, "_account_call", side_effect=lambda path, body, **k: (503, {"detail": "down"})):
            code, no = self.share("ana", other, request_id="press-0005")
            self.assertEqual(code, 503)
            self.assertIn("no credit was used", no["detail"])
        mine = self.call("ana", "GET", "/api/shares")[1]["shares"]
        self.assertEqual([(s["token"], s["pages"]) for s in mine], [(d["token"], 1)], "the old report is still the one the client sees")
        self.assertEqual((self.opens(d["url"]), self.opens(d["url"] + "/1.svg"), self.opens(d["url"] + "/2.svg")), (200, 200, 404))

    # ---------------------------------------------------------------- A01
    def test_a01_a_save_can_be_recognised_by_the_page_that_sent_it(self):
        pid = self.project()
        self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {"name": "One"}, "save_id": "abc12345"})
        code, d = self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 1, "project": {"name": "Two"}, "save_id": "abc99999"})
        self.assertEqual((code, d["current"]["save_id"]), (409, "abc12345"))
        self.call("ana", "PUT", f"/api/projects/{pid}", {"base_version": 2, "project": {"name": "Two"}, "save_id": "../x"})
        self.assertNotIn("save_id", self.call("ana", "GET", f"/api/projects/{pid}")[1])


del Team
