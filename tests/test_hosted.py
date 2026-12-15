"""Web version (SPACIO_HOSTED=1): sign-in required, one folder per person, credits through the account service,
desktop-only features off, same-site requests only. Uses a stand-in account service on a local port."""
import json
import os
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

import server

KEY = "k" * 40
USERS = {"tok-ana": "a" * 32, "tok-ben": "b" * 32}
CREDITS = {"a" * 32: 2, "b" * 32: 500}


class FakeAccount(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.headers.get("X-Service-Key") != KEY:
            return self._send(401, {"detail": "bad key"})
        uid = USERS.get(body.get("token"))
        if not uid:
            return self._send(401, {"detail": "not signed in"})
        st = {"user": {"id": uid, "email": None, "name": "x"}, "credits": CREDITS[uid], "subscription": {"active": False}}
        if self.path == "/internal/session":
            return self._send(200, st)
        if self.path == "/internal/usage":
            assert body["app"] == "spacio"
            if CREDITS[uid] <= 0:
                return self._send(402, {**st, "allowed": False, "message": "used up", "subscribe_url": "https://account.example.com/billing/subscribe"})
            CREDITS[uid] -= 1
            return self._send(200, {**st, "credits": CREDITS[uid], "allowed": True})
        self._send(404, {})

    def _send(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


class HostedTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.acct = ThreadingHTTPServer(("127.0.0.1", 0), FakeAccount)
        threading.Thread(target=self.acct.serve_forever, daemon=True).start()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.http.allow_lan = True
        self.origin = f"http://127.0.0.1:{self.http.server_port}"
        self.p = patch.multiple(server, HOSTED=True, DATA=self.tmp, PUBLIC_ORIGIN=self.origin, ACCOUNT_URL="https://account.example.com",
                                ACCOUNT_INTERNAL_URL=f"http://127.0.0.1:{self.acct.server_port}", SERVICE_KEY=KEY,
                                PROJ=os.path.join(self.tmp, "projects-should-not-be-used"))
        self.p.start()
        server._session_cache.clear()
        server._rate.clear()
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        CREDITS.update({"a" * 32: 2, "b" * 32: 500})

    def tearDown(self):
        self.http.shutdown(); self.http.server_close()
        self.acct.shutdown(); self.acct.server_close()
        self.p.stop()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def req(self, method, path, body=None, token=None, headers=None, follow=True):
        h = {"Content-Type": "application/json", **(headers or {})}
        if token:
            h["Cookie"] = f"rea_session={token}"
        r = urllib.request.Request(self.origin + path, data=json.dumps(body).encode() if body is not None else None, method=method, headers=h)
        opener = urllib.request.build_opener(*([] if follow else [NoRedirect()]))
        try:
            with opener.open(r, timeout=10) as resp:
                raw = resp.read()
                return resp.status, (json.loads(raw) if raw[:1] in (b"{", b"[") else raw), resp.headers
        except urllib.error.HTTPError as e:
            raw = e.read()
            return e.code, (json.loads(raw) if raw[:1] in (b"{", b"[") else raw), e.headers

    def test_api_needs_sign_in(self):
        code, body, _ = self.req("GET", "/api/projects")
        self.assertEqual(code, 401)
        self.assertTrue(body["login_url"].startswith("https://account.example.com/login?next="))
        self.assertEqual(self.req("GET", "/api/projects", token="forged")[0], 401)

    def test_pages_redirect_to_sign_in(self):
        code, _, h = self.req("GET", "/app.html?p=abc", follow=False)
        self.assertEqual(code, 303)
        self.assertIn("https://account.example.com/login?next=", h["Location"])
        self.assertIn("app.html", urllib.parse.unquote(h["Location"]))
        self.assertEqual(self.req("GET", "/js/util.js")[0], 200)        # static files stay public

    def test_each_person_sees_only_their_projects(self):
        code, doc, _ = self.req("POST", "/api/projects", {"project": {"name": "Ana's tower", "site": {}, "brief": {}}}, token="tok-ana")
        self.assertEqual(code, 201)
        pid = doc["id"]
        self.assertEqual([p["name"] for p in self.req("GET", "/api/projects", token="tok-ana")[1]], ["Ana's tower"])
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ben")[1], [])
        self.assertEqual(self.req("GET", f"/api/projects/{pid}", token="tok-ben")[0], 404)
        self.assertEqual(self.req("PUT", f"/api/projects/{pid}", {"project": {"name": "hijack", "site": {}, "brief": {}}, "force": True}, token="tok-ben")[0], 404)
        self.assertEqual(self.req("DELETE", f"/api/projects/{pid}", token="tok-ben")[0], 404)
        self.assertTrue(os.path.exists(os.path.join(self.tmp, "users", "a" * 32, "projects", pid + ".json")))
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "projects-should-not-be-used")))

    def test_credits_through_the_account_service(self):
        ok = lambda: self.req("POST", "/api/credits/use", {"action": "analysis sun", "request_id": "req12345678"}, token="tok-ana")
        self.assertEqual(ok()[0], 200)
        self.assertEqual(ok()[1]["credits"], 0)
        code, body, _ = ok()
        self.assertEqual(code, 402)
        self.assertEqual(body["subscribe_url"], "https://account.example.com/billing/subscribe")
        self.assertEqual(self.req("POST", "/api/credits/use", {"action": "x;rm -rf", "request_id": "req12345678"}, token="tok-ana")[0], 400)

    def test_desktop_only_features_are_off(self):
        for method, path in (("GET", "/api/cad/samples"), ("GET", "/api/bridge/settings"), ("POST", "/api/ai/chat"),
                             ("POST", "/api/generative/expo"), ("GET", "/api/ai/local_status"), ("GET", "/api/cad/file?name=x")):
            self.assertEqual(self.req(method, path, {} if method == "POST" else None, token="tok-ana")[0], 403, path)
        st = self.req("GET", "/api/ai/status", token="tok-ana")[1]
        self.assertFalse(any(v["enabled"] for k, v in st.items() if isinstance(v, dict)))

    def test_hosted_info(self):
        code, body, _ = self.req("GET", "/api/hosted", token="tok-ana")
        self.assertEqual(code, 200)
        self.assertTrue(body["hosted"])
        self.assertEqual(body["status"]["user"]["id"], "a" * 32)
        self.assertIsNone(self.req("GET", "/api/hosted")[1]["status"])

    def test_cross_site_and_wrong_host_refused(self):
        self.assertEqual(self.req("POST", "/api/projects", {"project": {"name": "x", "site": {}, "brief": {}}}, token="tok-ana",
                                  headers={"Origin": "https://evil.example.net"})[0], 403)
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ana", headers={"Sec-Fetch-Site": "cross-site"})[0], 403)
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ana", headers={"Host": "evil.example.net"})[0], 403)

    def test_account_deletion_hook(self):
        self.req("POST", "/api/projects", {"project": {"name": "a", "site": {}, "brief": {}}}, token="tok-ana")
        self.assertEqual(self.req("POST", "/internal/delete-user", {"user_id": "a" * 32})[0], 401)
        self.assertEqual(self.req("POST", "/internal/delete-user", {"user_id": "a" * 32}, headers={"X-Service-Key": KEY})[0], 200)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "users", "a" * 32)))

    def test_map_services_rate_limited_per_person(self):
        import time
        server._rate["b" * 32] = [time.time()] * 30          # 30 calls this minute already (no outside calls in the test)
        self.assertEqual(self.req("GET", "/api/geocode?q=dubai", token="tok-ben")[0], 429)
        self.assertEqual(self.req("POST", "/api/osm", {}, token="tok-ben")[0], 429)

    def test_demo_project_created_once_free_and_deletable(self):
        # Demo creation uses 0 credits (Ana starts with 2)
        code, body, _ = self.req("POST", "/api/onboarding/demo", {}, token="tok-ana")
        self.assertEqual(code, 201)
        self.assertTrue(body["created"])
        pid = body["project_id"]
        self.assertEqual(CREDITS["a" * 32], 2)
        self.assertEqual(body["project"]["name"], "Sample project, sample figures")
        self.assertTrue(body["project"]["is_demo"])
        # Verify synthetic demo has plot, 2 alternatives, parking and landscape
        code, full, _ = self.req("GET", f"/api/projects/{pid}", token="tok-ana")
        self.assertEqual(code, 200)
        proj = full["project"]
        self.assertEqual(len(proj["alternatives"]), 2)
        self.assertTrue(len(proj["site"]["plot"]) >= 4)
        self.assertTrue(len(proj["landscape"]["zones"]) >= 1)
        # Calling again does NOT create a second copy
        code2, body2, _ = self.req("POST", "/api/onboarding/demo", {}, token="tok-ana")
        self.assertEqual(code2, 200)
        self.assertFalse(body2["created"])
        self.assertEqual(len(self.req("GET", "/api/projects", token="tok-ana")[1]), 1)
        # Deletable, and stays deleted (does not resurrect on subsequent demo call)
        self.assertEqual(self.req("DELETE", f"/api/projects/{pid}", token="tok-ana")[0], 200)
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ana")[1], [])
        code3, body3, _ = self.req("POST", "/api/onboarding/demo", {}, token="tok-ana")
        self.assertEqual(code3, 200)
        self.assertFalse(body3["created"])
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ana")[1], [])

    def test_guide_dismissal_persists_per_user_in_hosted_mode(self):
        self.assertFalse(self.req("GET", "/api/onboarding", token="tok-ana")[1]["guide_dismissed"])
        code, body, _ = self.req("POST", "/api/onboarding/guide", {"dismissed": True, "lang": "ar"}, token="tok-ana")
        self.assertEqual(code, 200)
        self.assertTrue(body["guide_dismissed"])
        # Persists for Ana, remains False for Ben
        ana_st = self.req("GET", "/api/onboarding", token="tok-ana")[1]
        ben_st = self.req("GET", "/api/onboarding", token="tok-ben")[1]
        self.assertTrue(ana_st["guide_dismissed"])
        self.assertEqual(ana_st["lang"], "ar")
        self.assertFalse(ben_st["guide_dismissed"])

    def test_onboarding_requires_sign_in_and_same_site(self):
        self.assertEqual(self.req("GET", "/api/onboarding")[0], 401)
        self.assertEqual(self.req("POST", "/api/onboarding/demo", {})[0], 401)
        self.assertEqual(self.req("POST", "/api/onboarding/guide", {"dismissed": True}, token="tok-ana",
                                  headers={"Origin": "https://evil.example.net"})[0], 403)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


if __name__ == "__main__":
    unittest.main()
