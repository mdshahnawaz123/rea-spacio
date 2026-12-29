"""Web version (SPACIO_HOSTED=1): sign-in required, one folder per person, credits through the account service,
desktop-only features off, same-site requests only. Uses a stand-in account service on a local port."""
import json
import os
import shutil
import tempfile
import threading
import time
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
        self.assertEqual(self.req("GET", "/js/util.js")[0], 401)        # first-party JS requires sign-in
        self.assertEqual(self.req("GET", "/js/util.js", token="tok-ana")[0], 200)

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

    PAGE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210"><rect x="0" y="0" width="9" height="9" fill="#fff"/><text x="1" y="2">A &amp; B, online = yes</text><image x="0" y="0" width="5" height="5" href="data:image/png;base64,iVBORw0KGgo="/></svg>'

    def test_shared_report_opens_without_an_account_and_can_be_stopped(self):
        mk = lambda tok="tok-ben", path="/api/shares", **k: self.req("POST", path, {"title": "T <script>alert(1)</script>", "pages": [self.PAGE, self.PAGE], **k}, token=tok)
        self.assertEqual(mk(tok=None)[0], 401)
        code, sh, _ = mk(days=5)
        self.assertEqual(code, 201, sh)
        url = sh["url"][len(self.origin):]
        code, html, h = self.req("GET", url, headers={"Sec-Fetch-Site": "cross-site"})       # tapped in a chat, not signed in
        self.assertEqual(code, 200)
        self.assertNotIn(b"<script", html)
        self.assertIn("default-src 'none'", h["Content-Security-Policy"])
        code, svg, h = self.req("GET", url + "/2.svg")
        self.assertEqual((code, h["Content-Type"]), (200, "image/svg+xml; charset=utf-8"))
        self.assertIn("sandbox", h["Content-Security-Policy"])
        for bad in ("/3.svg", "/0.svg"):
            self.assertEqual(self.req("GET", url + bad)[0], 404)
        self.assertEqual(self.req("GET", "/s/" + "A" * 43)[0], 404)
        mine = self.req("GET", "/api/shares", token="tok-ben")[1]["shares"]
        self.assertEqual([(m["token"], m["opened"]) for m in mine], [(sh["token"], 1)])
        self.assertEqual(self.req("GET", "/api/shares", token="tok-ana")[1]["shares"], [])
        # another person can neither change nor stop it
        self.assertEqual(mk(tok="tok-ana", path="/api/shares/" + sh["token"])[0], 404)
        self.assertEqual(self.req("POST", f"/api/shares/{sh['token']}/stop", {}, token="tok-ana")[0], 404)
        # updating keeps the address
        code, again, _ = mk(path="/api/shares/" + sh["token"], pages=[self.PAGE])
        self.assertEqual((code, again["url"], again["pages"], again["opened"]), (200, sh["url"], 1, 1))
        self.assertEqual(self.req("POST", f"/api/shares/{sh['token']}/stop", {}, token="tok-ben")[0], 200)
        self.assertEqual(self.req("GET", url)[0], 404)

    def test_client_can_answer_on_a_shared_report(self):
        sh = self.req("POST", "/api/shares", {"title": "T", "pages": [self.PAGE], "options": ["Option A", "B <b>"]}, token="tok-ben")[1]
        url = sh["url"][len(self.origin):]
        self.assertIn(b"B &lt;b&gt;", self.req("GET", url)[1])

        def send(fields, **h):
            r = urllib.request.Request(self.origin + url + "/reply", data=urllib.parse.urlencode(fields).encode(), method="POST", headers={"Content-Type": "application/x-www-form-urlencoded", **h})
            try:
                with urllib.request.build_opener(NoRedirect()).open(r, timeout=10) as x:
                    return x.status
            except urllib.error.HTTPError as e:
                e.read()
                return e.code
        ok = {"choice": "Option A", "name": "Sara", "comment": "Nice <script>"}
        self.assertEqual(send({**ok, "choice": "Option Z"}), 400)
        self.assertEqual(send({**ok, "name": " "}), 400)
        self.assertEqual(send({**ok, "comment": "x" * 20000}), 400)
        self.assertEqual(send(ok, Origin="https://evil.example"), 403)
        self.assertEqual(send(ok), 303)
        got = self.req("GET", "/api/shares", token="tok-ben")[1]["shares"][0]
        self.assertEqual([(r["choice"], r["name"], r["comment"]) for r in got["replies"]], [("Option A", "Sara", "Nice <script>")])
        self.assertNotIn(b"Sara", self.req("GET", url)[1], "answers are shown to the owner only")
        codes = [send(ok) for _ in range(6)]
        self.assertIn(429, codes)
        self.assertEqual(self.req("POST", "/api/shares/" + sh["token"], {"pages": [self.PAGE]}, token="tok-ben")[1]["replies"][0]["name"], "Sara", "an update keeps the answers")

    def test_shared_report_refuses_active_content_confidential_projects_and_ends(self):
        def mk(**k):
            return self.req("POST", "/api/shares", {"title": "T", "pages": [self.PAGE], **k}, token="tok-ben")
        for bad in ("<script>1</script>", '<rect onload="x()"/>', '<image href="https://evil.example/x.png"/>', '<image href="data:image/svg+xml;base64,AA=="/>',
                    "<foreignObject/>", '<rect fill="url(https://evil.example)"/>', '<a href="javascript:1"/>', "<style>*{}</style>", "<use/>"):
            self.assertEqual(mk(pages=[self.PAGE.replace("</svg>", bad + "</svg>")])[0], 400, bad)
        for pages in ([], ["x"], [self.PAGE] * 13, "x", [1], ['<!DOCTYPE svg [<!ENTITY a "b">]>' + self.PAGE], [self.PAGE + "<b/>"]):
            self.assertEqual(mk(pages=pages)[0], 400)
        self.assertEqual(mk(confidential=True)[0], 403)
        pid = self.req("POST", "/api/projects", {"project": {"name": "P", "confidential": True}}, token="tok-ben")[1]["id"]
        self.assertEqual(mk(project_id=pid)[0], 403)
        doc = self.req("POST", "/api/projects", {"project": {"name": "P"}}, token="tok-ben")[1]
        url = mk(project_id=doc["id"])[1]["url"][len(self.origin):]
        self.assertEqual(self.req("GET", url)[0], 200)
        doc["project"]["confidential"] = True
        self.assertEqual(self.req("PUT", "/api/projects/" + doc["id"], {"project": doc["project"], "base_version": 1}, token="tok-ben")[0], 200)
        self.assertEqual(self.req("GET", url)[0], 404, "marking the project confidential closes its link")
        sh = mk()[1]
        with patch.object(server.time, "time", return_value=time.time() + 31 * 86400):
            self.assertIsNone(server._share_read(sh["token"]), "links end by themselves")
        sh = mk()[1]
        self.assertEqual(self.req("POST", "/internal/delete-user", {"user_id": "b" * 32}, headers={"X-Service-Key": KEY})[0], 200)
        self.assertEqual(self.req("GET", sh["url"][len(self.origin):])[0], 404, "links go with the account")

    def test_links_end_with_their_project_for_good(self):
        doc = self.req("POST", "/api/projects", {"project": {"name": "P"}}, token="tok-ben")[1]
        mk = lambda: self.req("POST", "/api/shares", {"title": "T", "pages": [self.PAGE], "project_id": doc["id"]}, token="tok-ben")
        url = mk()[1]["url"][len(self.origin):]
        self.assertEqual(self.req("GET", url + "/1.svg")[0], 200)
        doc["project"]["confidential"] = True
        self.req("PUT", "/api/projects/" + doc["id"], {"project": doc["project"], "base_version": 1}, token="tok-ben")
        self.assertEqual(self.req("DELETE", "/api/projects/" + doc["id"], token="tok-ben")[0], 200)
        self.assertEqual(self.req("GET", url)[0], 404)
        self.assertEqual(self.req("GET", url + "/1.svg")[0], 404)
        self.assertEqual(mk()[0], 404, "a deleted project cannot be shared")
        self.assertEqual(os.listdir(os.path.join(self.tmp, "shares")), [], "nothing of the link is left on the disk")

    def test_opening_a_page_from_another_site_works_but_its_requests_do_not(self):
        h = {"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}
        self.assertEqual(self.req("GET", "/", token="tok-ana", headers=h)[0], 200)
        self.assertEqual(self.req("GET", "/api/projects", token="tok-ana", headers=h)[0], 403)
        self.assertEqual(self.req("GET", "/", token="tok-ana", headers={**h, "Sec-Fetch-Dest": "iframe"})[0], 403)
        self.assertEqual(self.req("POST", "/api/projects", {}, token="tok-ana", headers=h)[0], 403)

    def test_nothing_is_read_from_strangers_and_storage_has_a_limit(self):
        for path in ("/nothing", "/api/health", "/api/hosted"):
            self.assertEqual(self.req("POST", path, {"a": 1})[0], 401, path)
        self.assertEqual(self.req("POST", "/api/projects", {"project": {"name": "P", "a": [[]] * 300001}}, token="tok-ana")[0], 400)
        doc = self.req("POST", "/api/projects", {"project": {"name": "P"}}, token="tok-ana")[1]
        with patch.object(server, "USER_BYTES", 100):
            self.assertEqual(self.req("POST", "/api/projects", {"project": {"name": "Q"}}, token="tok-ana")[0], 413)
            self.assertEqual(self.req("PUT", "/api/projects/" + doc["id"], {"project": {"name": "Q"}, "base_version": 1}, token="tok-ana")[0], 413)
            self.assertEqual(self.req("DELETE", "/api/projects/" + doc["id"], token="tok-ana")[0], 200, "a full storage can always be emptied")
        plot = [[i, i % 7] for i in range(1001)]
        self.assertEqual(self.req("POST", "/api/projects", {"project": {"name": "P", "site": {"plot": plot}}}, token="tok-ana")[0], 400)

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
        # Verify synthetic demo has plot, 3 alternatives, parking and landscape
        code, full, _ = self.req("GET", f"/api/projects/{pid}", token="tok-ana")
        self.assertEqual(code, 200)
        proj = full["project"]
        self.assertEqual(len(proj["alternatives"]), 3)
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
