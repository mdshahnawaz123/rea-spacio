"""B02: when the account service does not answer, nobody is treated as signed out and nobody is sent to its sign-in page."""
import time
import urllib.error
import urllib.request
from unittest.mock import patch

import server
from tests.test_teamwork import TeamTests as Team


class AccountDownTests(Team):
    locals().update({n: None for n in dir(Team) if n.startswith("test_")})

    def setUp(self):
        super().setUp()
        server._account_down[0] = 0.0
        self.addCleanup(server._account_down.__setitem__, 0, 0.0)

    def down(self, code=503, detail="The account service could not be reached."):
        return patch.object(server, "_account_call", side_effect=lambda path, body, **k: (code, {"detail": detail}))

    def forget(self):
        with server._session_lock:
            server._session_cache.clear()

    def page(self, path, who="ana"):
        class Stay(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a):
                return None
        r = urllib.request.Request(self.origin + path, headers={"Cookie": f"{server.SESSION_COOKIE}=tok-{who}"})
        try:
            res = urllib.request.build_opener(Stay).open(r, timeout=10)
        except urllib.error.HTTPError as e:
            res = e
        with res:
            return res.status, dict(res.headers), res.read().decode()

    def test_unknown_is_not_signed_out(self):
        for code, detail in ((503, "x"), (500, ""), (502, ""), (401, "Bad service key.")):
            self.forget()
            server._account_down[0] = 0.0
            with self.down(code, detail):
                got, d = self.call("ana", "GET", "/api/projects")
                self.assertEqual((got, d["code"]), (503, "account_down"), (code, detail))
                self.assertNotIn("login_url", d)
                got, head, text = self.page("/app.html?p=" + "a" * 12)
                self.assertEqual(got, 503)
                self.assertNotIn("Location", head)
                self.assertIn("Your projects are safe", text)
                self.assertIn('dir="rtl"', text)
                self.assertTrue(self.call("ana", "GET", "/api/hosted")[1]["account_down"])

    def test_signed_out_is_still_signed_out(self):
        self.forget()
        got, d = self.call("nobody", "GET", "/api/projects")
        self.assertEqual(got, 401)
        self.assertIn("login_url", d)
        got, head, _ = self.page("/app.html", "nobody")
        self.assertEqual(got, 303)
        self.assertTrue(head["Location"].startswith("https://account.example.com/login"))

    def test_a_person_at_work_goes_on_for_a_few_minutes(self):
        pid = self.project()
        real = time.time
        with self.down() as asked:
            for later in (31, 200):
                with patch.object(server.time, "time", side_effect=lambda: real() + later):
                    self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}/version")[0], 200)
            before = asked.call_count
            with patch.object(server.time, "time", side_effect=lambda: real() + 201):
                self.call("ana", "GET", f"/api/projects/{pid}/version")
            self.assertEqual(asked.call_count, before, "a service that is down is not asked at every request")
            with patch.object(server.time, "time", side_effect=lambda: real() + 400):
                self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}/version")[0], 503, "not for ever")
        with patch.object(server.time, "time", side_effect=lambda: real() + 500):
            self.assertEqual(self.call("ana", "GET", f"/api/projects/{pid}/version")[0], 200, "back by itself")

    def test_a_save_is_refused_in_words_and_can_be_repeated(self):
        pid = self.project()
        self.forget()
        body = {"base_version": 1, "project": {"name": "New"}}
        with self.down():
            got, d = self.call("ana", "PUT", f"/api/projects/{pid}", body)
            self.assertEqual((got, d["code"]), (503, "account_down"))
        server._account_down[0] = 0.0
        self.assertEqual(self.call("ana", "PUT", f"/api/projects/{pid}", body)[0], 200)


del Team
