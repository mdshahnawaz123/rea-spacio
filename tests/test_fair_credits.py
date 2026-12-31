"""Phase 3, the server: the balance shown is the balance there is, a link that is not made costs nothing, signing out, and every paid
button has a name that the price table of the account service knows."""
import os
import re
import tempfile
import time
import unittest
from unittest.mock import patch

import server
from tests.test_hosted import HostedTests
from tests.tools.account_stub import Account

PAGE, REQ = HostedTests.PAGE, HostedTests.req
del HostedTests
ANA, UID = "tok-ana", "a" * 32


class FairCredits(unittest.TestCase):
    req = REQ

    def setUp(self):
        from http.server import ThreadingHTTPServer
        import threading
        self.acct = Account({ANA: (UID, "Ana")}, credits=5)
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.http.allow_lan = True
        self.origin = f"http://127.0.0.1:{self.http.server_port}"
        self.p = patch.multiple(server, HOSTED=True, DATA=tempfile.mkdtemp(), PUBLIC_ORIGIN=self.origin, ACCOUNT_URL="https://account.example.com",
                                ACCOUNT_INTERNAL_URL=self.acct.serve(), SERVICE_KEY="k" * 40, UNDO_WAITS=(0, 0.2, 0.2, 0.2, 0.2))
        self.p.start()
        server._session_cache.clear()
        server._plans_cache[:] = [0.0, None]
        server._account_down[0] = 0.0
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def tearDown(self):
        for h in (self.http, self.acct.http):
            h.shutdown()
            h.server_close()
        self.p.stop()
        server._account_down[0] = 0.0

    def use(self, action="export ifc", rid="press-0001"):
        return self.req("POST", "/api/credits/use", {"action": action, "request_id": rid}, token=ANA)[:2]

    def hosted(self, **headers):
        return self.req("GET", "/api/hosted", token=ANA, headers=headers)[1]

    def link(self, pid, rid="press-0001"):
        return self.req("POST", "/api/shares", {"project_id": pid, "title": "T", "pages": [PAGE], "request_id": rid}, token=ANA)[:2]

    def until(self, what, seconds=5):
        end = time.time() + seconds
        while time.time() < end and not what():
            time.sleep(0.05)
        return what()

    def test_the_balance_is_right_at_once(self):
        self.assertEqual(self.hosted()["status"]["credits"], 5)
        self.assertEqual(self.use()[1]["credits"], 4)
        self.assertEqual(self.hosted()["status"]["credits"], 4, "not the number from before the charge")

    def test_a_result_that_could_not_be_shown_is_given_back_once(self):
        undo = lambda rid="press-0001": self.req("POST", "/api/credits/undo", {"request_id": rid}, token=ANA)[0]
        self.assertEqual(undo(), 404, "never counted")
        self.use()
        self.assertEqual((undo(), self.acct.credits[UID], self.hosted()["status"]["credits"]), (200, 5, 5))
        self.assertEqual((undo(), self.acct.credits[UID]), (404, 5))
        self.use(rid="press-0002")
        server._just_used[(UID, "press-0002")] -= 121
        self.assertEqual((undo("press-0002"), self.acct.credits[UID]), (404, 4), "two minutes later it is no longer taken back")

    def test_a_new_subscription_is_seen_when_asked_afresh(self):
        self.assertFalse(self.hosted()["status"]["subscription"]["active"])
        self.acct.pro.add(UID)
        self.assertFalse(self.hosted()["status"]["subscription"]["active"], "remembered for 30 seconds")
        for k, (end, st, at) in list(server._session_cache.items()):
            server._session_cache[k] = (end, st, at - 3)
        self.assertTrue(self.hosted(**{"X-Fresh": "1"})["status"]["subscription"]["active"])

    def test_the_same_press_costs_one_credit(self):
        self.assertEqual([self.use()[0], self.use()[0], self.acct.credits[UID]], [200, 200, 4])
        self.assertEqual(self.use("analysis sun")[0], 409, "a number belongs to one action")
        self.assertEqual(self.acct.credits[UID], 4)

    def test_plans_and_prices_come_from_the_account_service(self):
        p = self.hosted()["plans"]
        self.assertEqual([x["price"] for x in p["plans"]], ["10", "100"])
        self.assertNotIn("plans", self.req("GET", "/api/hosted")[1], "nothing for people who are not signed in")
        self.hosted()
        self.assertEqual(self.acct.calls.count("/internal/plans"), 1, "asked once, then remembered")

    def test_a_link_whose_charge_got_lost_is_given_back(self):
        pid = self.req("POST", "/api/projects", {"project": {"name": "T", "site": {}, "brief": {}}}, token=ANA)[1]["id"]
        self.acct.fault.add("lost")
        self.assertEqual(self.link(pid)[0], 503)
        self.assertEqual(self.req("GET", "/api/shares", token=ANA)[1]["shares"], [])
        self.assertTrue(self.until(lambda: self.acct.credits[UID] == 5), "taken, then given back")
        self.acct.fault.clear()
        self.assertEqual((self.link(pid)[0], self.acct.credits[UID]), (201, 4), "the same press again works and is paid once")
        self.assertTrue(self.until(lambda: not os.listdir(os.path.join(server.DATA, "undo"))))

    def test_a_refund_survives_a_restart(self):
        self.use(rid="press-0009")
        self.acct.fault.add("down")
        with patch.object(server, "UNDO_WAITS", (0,)):
            server._give_back(UID, "press-0009")
            time.sleep(0.4)
        self.assertEqual(len(os.listdir(os.path.join(server.DATA, "undo"))), 1)
        self.acct.fault.clear()
        server._give_back_rest()
        self.assertTrue(self.until(lambda: self.acct.credits[UID] == 5))

    def test_sign_out(self):
        self.assertEqual(self.req("POST", "/api/sign-out", {}, token=ANA)[1]["next"], "https://account.example.com/")
        self.assertEqual(self.req("GET", "/api/projects", token=ANA)[0], 401)
        self.assertEqual(self.req("POST", "/api/sign-out", {}, token=ANA, headers={"Origin": "https://elsewhere.example"})[0], 403)

    def test_sign_out_that_did_not_work_is_said(self):
        self.hosted()
        self.acct.fault.add("down")
        code, d, _ = self.req("POST", "/api/sign-out", {}, token=ANA)
        self.assertEqual(code, 503)
        self.assertIn("still signed in", d["detail"])

    def test_on_this_computer_there_is_no_account(self):
        with patch.multiple(server, HOSTED=False):
            d = self.req("GET", "/api/hosted")[1]
            self.assertEqual((d["hosted"], d["status"], "plans" in d), (False, None, False))
            self.assertEqual(self.req("POST", "/api/sign-out", {})[0], 404)


if __name__ == "__main__":
    unittest.main()
