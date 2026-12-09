"""The Masterplan Twin bridge in REA Spacio's server: the key stays here, answers are cached, and a connection
that cannot be reached is reported rather than guessed.

A small stand-in HTTP server plays Masterplan Twin so the client side is tested on its own; it is not the real
application, and the real contract is tested on the Masterplan Twin side.
"""
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import server


def outline(model_id=7, contract=1):
    return {
        "contract": contract, "generated_at": "2026-11-16T06:00:00Z",
        "model": {"id": model_id, "name": f"Model {model_id}", "sha256": "abc", "version": 2, "status": "ready"},
        "project": {"id": 3, "name": "Expo plot"},
        "storeys": [{"global_id": "S0", "name": "L00", "elevation": 0, "height": 3.2,
                     "outline": [{"outer": [[0, 0], [20, 0], [20, 10], [0, 10]], "holes": []}], "area": 200, "spaces": []}],
        "building": {"outline": [{"outer": [[0, 0], [20, 0], [20, 10], [0, 10]], "holes": []}], "area": 200, "height": 3.2},
        "units": [], "report": {"storeys": 1, "spaces": 0, "skipped": [], "skipped_total": 0},
    }


class FakeTwin(BaseHTTPRequestHandler):
    """Stands in for Masterplan Twin: checks the key, answers the three bridge routes."""
    contract = 1
    seen = []

    def log_message(self, *a):
        pass

    def do_GET(self):
        FakeTwin.seen.append((self.path, self.headers.get("Authorization") or ""))
        if (self.headers.get("Authorization") or "") != "Bearer good-key":
            return self._send(401, {"detail": "This key is not known here."})
        if self.path.startswith("/api/bridge/ping"):
            return self._send(200, {"ok": True, "app": "Masterplan Twin", "contract": FakeTwin.contract,
                                    "via": "token", "label": "REA Spacio", "project_id": None})
        if "/concept-outline" in self.path:
            return self._send(200, outline())
        if self.path.startswith("/api/bridge/models"):
            return self._send(200, [{"id": 7, "name": "Model 7", "status": "ready", "project_name": "Expo plot",
                                     "has_outline": True, "version": 2}])
        self._send(404, {"detail": "no such route"})

    def _send(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class BridgeTests(unittest.TestCase):
    def setUp(self):
        FakeTwin.contract = 1
        FakeTwin.seen = []
        self.tmp = tempfile.TemporaryDirectory()
        bridge = os.path.join(self.tmp.name, "bridge")
        self.paths = patch.multiple(server, BRIDGE=bridge, BRIDGE_CACHE=os.path.join(bridge, "cache"))
        self.paths.start()
        self.twin = ThreadingHTTPServer(("127.0.0.1", 0), FakeTwin)
        threading.Thread(target=self.twin.serve_forever, daemon=True).start()
        self.twin_url = f"http://127.0.0.1:{self.twin.server_port}"
        self.app = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.app.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.app.server_port}"

    def stop_twin(self):
        if self.twin is not None:
            self.twin.shutdown()
            self.twin.server_close()
            self.twin = None

    def tearDown(self):
        self.stop_twin()
        self.app.shutdown()
        self.app.server_close()
        self.paths.stop()
        self.tmp.cleanup()

    def req(self, path, method="GET", data=None):
        body = None if data is None else json.dumps(data).encode()
        r = urllib.request.Request(self.base + path, data=body, method=method,
                                   headers={"Content-Type": "application/json"})
        try:
            res = urllib.request.urlopen(r, timeout=10)
        except urllib.error.HTTPError as e:
            res = e
        with res:
            return res.status, json.loads(res.read())

    def connect(self, url=None, token="good-key"):
        return self.req("/api/bridge/settings", "POST", {"url": url or self.twin_url, "token": token})

    # ------------------------------------------------------------------ connecting
    def test_connects_and_keeps_the_key_out_of_the_browser(self):
        code, out = self.connect()
        self.assertEqual((code, out["ok"]), (200, True), out)
        code, got = self.req("/api/bridge/settings")
        self.assertTrue(got["configured"])
        self.assertEqual(got["url"], self.twin_url)
        self.assertNotIn("token", json.dumps(got), "the key is never sent to the browser")
        on_disk = json.load(open(os.path.join(server.BRIDGE, "settings.json")))
        self.assertEqual(on_disk["token"], "good-key", "it is kept by this server only")

    def test_refuses_an_address_off_this_computer(self):
        code, out = self.connect(url="https://example.com")
        self.assertFalse(out["ok"])
        self.assertIn("on this computer", out["error"])
        self.assertFalse(os.path.exists(os.path.join(server.BRIDGE, "settings.json")), "nothing is saved")

    def test_the_browser_cannot_lift_the_restriction(self):
        # reviewed 2026-11-17: a browser flag used to permit any host; only the owner's environment setting can
        for flag in ({"allow_remote": True}, {"remote": True}):
            code, out = self.req("/api/bridge/settings", "POST", {"url": "https://example.com", "token": "k", **flag})
            self.assertFalse(out["ok"], flag)
            self.assertIn("on this computer", out["error"])
        self.assertFalse(os.path.exists(os.path.join(server.BRIDGE, "settings.json")), "nothing is saved")

    def test_remote_needs_the_owner_setting_https_and_a_public_address(self):
        ok = server._bridge_url_ok
        with patch.dict(os.environ, {"SPACIO_ALLOW_REMOTE_BRIDGE": ""}):
            self.assertFalse(ok("https://twin.example.org")[0])
            self.assertTrue(ok("http://127.0.0.1:8810")[0])
        with patch.dict(os.environ, {"SPACIO_ALLOW_REMOTE_BRIDGE": "1"}):
            self.assertFalse(ok("http://twin.example.org")[0], "plain http to another computer is refused")
            self.assertFalse(ok("https://169.254.169.254")[0], "cloud metadata address is refused")
            self.assertFalse(ok("https://0.0.0.0")[0])
            with patch.object(server.socket, "getaddrinfo", return_value=[(2, 1, 6, "", ("169.254.169.254", 443))]):
                self.assertFalse(ok("https://looks-public.example")[0], "a name resolving to link-local is refused")
            with patch.object(server.socket, "getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
                self.assertTrue(ok("https://twin.example.org")[0])

    def test_a_bad_key_is_reported_and_not_saved(self):
        code, out = self.connect(token="wrong-key")
        self.assertFalse(out["ok"])
        self.assertIn("refused the key", out["error"])
        self.assertFalse(self.req("/api/bridge/settings")[1]["configured"])

    def test_an_unreachable_masterplan_twin_says_so(self):
        code, out = self.connect(url="http://127.0.0.1:9")
        self.assertFalse(out["ok"])
        self.assertIn("not reachable", out["error"])

    def test_a_contract_it_does_not_understand_is_refused(self):
        FakeTwin.contract = 99
        code, out = self.connect()
        self.assertFalse(out["ok"])
        self.assertIn("contract 99", out["error"])
        self.assertFalse(self.req("/api/bridge/settings")[1]["configured"], "a connection it cannot read is not kept")

    def test_a_working_connection_survives_a_failed_change(self):
        self.connect()
        self.connect(token="wrong-key")
        got = self.req("/api/bridge/settings")[1]
        self.assertTrue(got["configured"], "the old connection is kept when a new one fails")
        self.assertEqual(self.req("/api/bridge/models")[1]["ok"], True)

    # ------------------------------------------------------------------ reading and caching
    def test_reads_a_model_and_keeps_a_copy_for_later(self):
        self.connect()
        code, out = self.req("/api/bridge/models")
        self.assertTrue(out["ok"])
        self.assertEqual(out["models"][0]["id"], 7)

        code, got = self.req("/api/bridge/outline?model_id=7")
        self.assertEqual((code, got["ok"], got["source"]), (200, True, "masterplan twin"))
        self.assertEqual(got["outline"]["model"]["id"], 7)
        self.assertTrue(os.path.exists(os.path.join(server.BRIDGE_CACHE, "model_7.json")), "the answer is kept here")

        listed = self.req("/api/bridge/cache")[1]["cached"]
        self.assertEqual([c["model_id"] for c in listed], [7])
        self.assertEqual(listed[0]["storeys"], 1)
        self.assertTrue(listed[0]["saved_at"])

    def test_the_saved_copy_is_used_when_masterplan_twin_is_off(self):
        self.connect()
        self.req("/api/bridge/outline?model_id=7")
        self.stop_twin()
        code, got = self.req("/api/bridge/outline?model_id=7")
        self.assertEqual((got["ok"], got["source"]), (True, "cache"))
        self.assertEqual(got["outline"]["model"]["id"], 7, "the design work continues from the copy")
        self.assertIn("not reachable", got["note"], "and it says why it used the copy")
        listed = self.req("/api/bridge/models")[1]
        self.assertFalse(listed["ok"])
        self.assertEqual([c["model_id"] for c in listed["cached"]], [7], "the models saved here are still offered")

    def test_cached_only_never_calls_out(self):
        self.connect()
        self.req("/api/bridge/outline?model_id=7")
        before = len(FakeTwin.seen)
        got = self.req("/api/bridge/outline?model_id=7&cached=1")[1]
        self.assertEqual(got["source"], "cache")
        self.assertEqual(len(FakeTwin.seen), before, "asking for the saved copy does not call Masterplan Twin")

    def test_a_model_that_was_never_read_is_not_invented(self):
        self.connect()
        self.stop_twin()
        got = self.req("/api/bridge/outline?model_id=99")[1]
        self.assertFalse(got["ok"])
        self.assertTrue(got["offline"])
        self.assertTrue(got["error"])

    def test_without_a_connection_nothing_pretends_to_work(self):
        self.assertFalse(self.req("/api/bridge/settings")[1]["configured"])
        out = self.req("/api/bridge/models")[1]
        self.assertFalse(out["ok"])
        self.assertIn("No connection", out["error"])
        self.assertEqual(self.req("/api/bridge/outline?model_id=1")[1]["ok"], False)
        self.assertEqual(self.req("/api/bridge/outline?model_id=x")[0], 400)

    def test_removing_the_connection_keeps_the_models_already_saved(self):
        self.connect()
        self.req("/api/bridge/outline?model_id=7")
        out = self.req("/api/bridge/settings", "POST", {"clear": True})[1]
        self.assertTrue(out["ok"])
        self.assertFalse(self.req("/api/bridge/settings")[1]["configured"])
        self.assertEqual([c["model_id"] for c in self.req("/api/bridge/cache")[1]["cached"]], [7])
        self.assertEqual(self.req("/api/bridge/outline?model_id=7&cached=1")[1]["source"], "cache")


if __name__ == "__main__":
    unittest.main()
