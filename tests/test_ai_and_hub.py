"""AI needs a named project that is not confidential; ArchiTwin Hub: sign-in, the named project, Confidential, limits, no inner address."""
import json, os, sys, tempfile, threading, unittest, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server
from tests.tools.account_stub import Account

ANA, BEN = "a" * 32, "b" * 32


class Hub(BaseHTTPRequestHandler):
    """Behaves like the Hub: only /api/auth/rea makes a session from the account; changes need the csrf token."""
    signins, got, sessions, mode, leak = 0, [], {}, "", []

    def log_message(self, *a):
        pass

    def say(self, code, body=b"{}", **headers):
        self.send_response(code)
        for k, v in headers.items():
            self.send_header(k.replace("_", "-"), v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_any(self):
        cookies = dict(c.strip().split("=", 1) for c in (self.headers.get("Cookie") or "").split(";") if "=" in c)
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else b""
        path = self.path.split("?")[0]
        if path == "/elsewhere":
            Hub.leak.append(self.headers.get("Cookie"))
            return self.say(200)
        if path == "/api/auth/rea":
            if Hub.mode == "no-account" or not cookies.get("rea_session"):
                return self.say(303, Location="https://account.example.com/login")
            Hub.signins += 1
            sid = f"s{Hub.signins}"
            Hub.sessions[sid] = cookies["rea_session"]
            return self.say(303, Location="/", Set_Cookie=f"session_id={sid}; HttpOnly; Path=/")
        known = Hub.sessions.get(cookies.get("session_id")) == cookies.get("rea_session") and cookies.get("rea_session")
        if path == "/api/auth/status":
            return self.say(200, json.dumps({"csrf_token": "csrf-" + cookies["session_id"] if known else None}).encode())
        if not known:
            return self.say(401, b'{"detail": "Authentication required"}')
        if Hub.mode == "redirect":
            return self.say(302, Location=f"http://127.0.0.1:{self.server.server_port}/elsewhere")
        if Hub.mode == "huge":
            return self.say(200, b'"' + b"x" * (server.TWIN_ANSWER_MAX + 10) + b'"')
        if Hub.mode == "broken":
            return self.say(500, b"Traceback at http://twin:8000/secret")
        if Hub.mode == "credits":
            return self.say(402, b'{"detail": {"message": "Your credits are used up.", "subscribe_url": "https://account.example.com/pricing", "credits": 0}}')
        if path == "/api/projects":
            return self.say(200, json.dumps([{"id": 3, "name": "Marina", "is_confidential": False, "inner": "x"}, {"id": 4, "name": "Quiet", "is_confidential": True}]).encode())
        if self.headers.get("X-CSRF-Token") != "csrf-" + cookies["session_id"]:
            return self.say(403, b'{"detail": "CSRF token missing"}')
        Hub.got.append((path, json.loads(body)))
        return self.say(201, b'{"version_no": 7}')

    do_GET = do_POST = handle_any


class AiAndHub(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hub = ThreadingHTTPServer(("127.0.0.1", 0), Hub)
        cls.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.base = f"http://127.0.0.1:{cls.http.server_port}"
        cls.inner = f"http://127.0.0.1:{cls.hub.server_port}"
        account = Account({"tok-ana": (ANA, "Ana"), "tok-ben": (BEN, "Ben")}).serve()
        cls.patches = [patch.multiple(server, HOSTED=True, DATA=tempfile.mkdtemp(), PUBLIC_ORIGIN=cls.base, SERVICE_KEY="k" * 40, ACCOUNT_URL="https://account.example.com",
                                      ACCOUNT_INTERNAL_URL=account, TWIN_INTERNAL_URL=cls.inner, TWIN_PUBLIC_URL="https://twin.example.com")]
        for p in cls.patches:
            p.start()
        for h in (cls.hub, cls.http):
            threading.Thread(target=h.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        for h in (cls.hub, cls.http):
            h.shutdown()
        for p in cls.patches:
            p.stop()

    def setUp(self):
        Hub.mode, Hub.got, Hub.leak = "", [], []
        server._rate.clear()
        server._twin_sessions.clear()

    def call(self, method, path, body=None, token="tok-ana"):
        req = urllib.request.Request(self.base + path, None if body is None else json.dumps(body).encode(), {"Content-Type": "application/json", "Cookie": f"rea_session={token}"}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def make(self, confidential=False, token="tok-ana"):
        return self.call("POST", "/api/projects", {"project": {"name": "P", "confidential": confidential}}, token)[1]["id"]

    def publish(self, source, to=3, token="tok-ana", **more):
        return self.call("POST", "/api/twin/publish", {"project_id": to, "source_id": source, "package": {"package_id": "x1"}, **more}, token)

    def test_the_hub_signs_the_person_in_and_takes_the_design(self):
        before = Hub.signins
        code, r = self.call("GET", "/api/twin/projects")
        self.assertEqual((code, r["projects"]), (200, [{"id": 3, "name": "Marina", "is_confidential": False}, {"id": 4, "name": "Quiet", "is_confidential": True}]))
        code, r = self.publish(self.make())
        self.assertEqual((code, r["concept"]["version_no"], r["open_url"]), (201, 7, "https://twin.example.com/?project=3"))
        self.assertEqual(Hub.got[0][0], "/api/projects/3/concepts/pull-live")
        self.assertEqual(Hub.signins, before + 1, "one session of the Hub for several requests")

    def test_two_people_never_share_a_session_of_the_hub(self):
        self.call("GET", "/api/twin/projects")
        self.call("GET", "/api/twin/projects", token="tok-ben")
        self.assertEqual({v[1]: Hub.sessions[v[1]] for v in server._twin_sessions.values()}.values().__len__(), 2)
        self.assertEqual({Hub.sessions[v[1]] for v in server._twin_sessions.values()}, {"tok-ana", "tok-ben"})

    def test_a_session_that_the_hub_ended_is_made_anew_once(self):
        self.call("GET", "/api/twin/projects")
        Hub.sessions.clear()
        self.assertEqual(self.call("GET", "/api/twin/projects")[0], 200)

    def test_no_account_at_the_hub(self):
        Hub.mode = "no-account"
        code, r = self.call("GET", "/api/twin/projects")
        self.assertEqual(code, 401)
        self.assertNotIn("login_url", r, "the person is signed in here: no jump to the sign-in page")

    def test_a_confidential_design_only_goes_to_a_confidential_project(self):
        secret = self.make(True)
        code, r = self.publish(secret, 3)
        self.assertEqual((code, r["code"]), (403, "hub_not_confidential"))
        self.assertEqual(self.publish(secret, 3, confidential=False)[0], 403, "the saved project decides, not the page")
        self.assertEqual(self.publish(secret, 99)[0], 403)
        self.assertEqual(Hub.got, [])
        self.assertEqual(self.publish(secret, 4)[0], 201)

    def test_the_source_must_be_named_and_visible(self):
        self.assertEqual(self.publish(None)[0], 400)
        self.assertEqual(self.publish("../etc")[0], 400)
        self.assertEqual(self.publish(self.make(), token="tok-ben")[0], 404, "a project of somebody else")
        self.assertEqual(self.publish("lb0123456789")[0], 403, "a project of this browser without a statement counts as confidential")
        self.assertEqual(Hub.got, [])
        self.assertEqual(self.publish("lb0123456789", confidential=False)[0], 201)

    def test_plain_words_and_never_the_inner_address(self):
        for mode, code in (("redirect", 502), ("huge", 502), ("broken", 502), ("credits", 402)):
            Hub.mode = mode
            got, r = self.call("GET", "/api/twin/projects")
            text = json.dumps(r)
            self.assertEqual(got, code, mode)
            self.assertIsInstance(r["detail"], str)
            for bad in ("127.0.0.1", "8000", "Traceback"):
                self.assertNotIn(bad, text, mode)
        self.assertEqual(r["subscribe_url"], "https://account.example.com/pricing")
        self.assertEqual(Hub.leak, [], "a redirect is not followed, so the sign-in goes nowhere else")
        with patch.object(server, "TWIN_INTERNAL_URL", "http://127.0.0.1:9"):
            server._twin_sessions.clear()
            code, r = self.call("GET", "/api/twin/projects")
            self.assertEqual(code, 502)
            self.assertNotIn("127.0.0.1", json.dumps(r))
        with patch.object(server, "TWIN_INTERNAL_URL", ""):
            self.assertEqual(self.call("GET", "/api/twin/projects")[0], 503)

    def test_too_many_requests(self):
        codes = [self.call("GET", "/api/twin/projects")[0] for _ in range(31)]
        self.assertEqual((codes[29], codes[30]), (200, 429))
        self.assertEqual(self.call("GET", "/api/twin/projects", token="tok-ben")[0], 200, "counted for each person")

    def test_the_web_version_answers_no_ai(self):
        for path in ("chat", "optimize", "redraw", "copilot", "render", "render-image"):
            self.assertEqual(self.call("POST", "/api/ai/" + path, {"provider": "gemini", "project_id": self.make()})[0], 403)


class AiOnTheDesktop(unittest.TestCase):
    ROUTES = ("optimize", "redraw", "render", "copilot", "chat", "render-image")

    def setUp(self):
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.outbound = []
        env = {"SPACIO_ENABLE_CLOUD_AI": "1", "GEMINI_API_KEY": "k"}
        for p in (patch.object(server, "DATA", tempfile.mkdtemp()), patch.dict(os.environ, env)):
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(self.http.shutdown)

    def ask(self, route, body):
        """(code, was anything sent outside): the answer of the AI is a stand-in."""
        real, out = urllib.request.urlopen, []

        def urlopen(req, *a, **k):
            url = req.full_url if hasattr(req, "full_url") else str(req)
            if url.startswith("http://127.0.0.1"):
                return real(req, *a, **k)
            out.append(url)
            raise OSError("stand-in")
        with patch("urllib.request.urlopen", side_effect=urlopen):
            req = urllib.request.Request(f"http://127.0.0.1:{self.http.server_port}/api/ai/{route}", json.dumps({"provider": "gemini", "message": "hi", **body}).encode(), {"Content-Type": "application/json"})
            try:
                with real(req, timeout=20) as r:
                    return r.status, bool(out)
            except urllib.error.HTTPError as e:
                return e.code, bool(out)

    def test_a_request_that_names_no_project_is_refused(self):
        for r in self.ROUTES:
            self.assertEqual(self.ask(r, {}), (400, False), r)
            self.assertEqual(self.ask(r, {"project_id": "lb0123456789"}), (403, False), r)
            self.assertEqual(self.ask(r, {"project_id": "lb0123456789", "confidential": True}), (403, False), r)
        self.assertEqual(self.ask("chat", {"project_id": "lb0123456789", "confidential": False}), (502, True), "stated as open: it is sent")

    def test_the_answer_of_the_ai_cannot_change_who_answered(self):
        src = open(os.path.join(os.path.dirname(server.__file__), "server.py"), encoding="utf-8").read()
        self.assertLess(src.index("**chat_resp"), src.index('"provider": provider,\n                        "model": m_name\n'))
        for gone in ("powered by Anthropic Claude", '"delete_ids_or_names"', '"brief_patch"'):
            self.assertNotIn(gone, src)


if __name__ == "__main__":
    unittest.main()
