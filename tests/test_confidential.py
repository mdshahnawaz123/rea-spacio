"""Confidential projects are never sent to cloud AI (review 2026-11-09).

The server reads the saved project named in project_id and refuses every cloud AI route for a
confidential one, before any outbound call. Local rendering on this PC stays allowed.
"""
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import server

CLOUD_ROUTES = ("/api/ai/optimize", "/api/ai/redraw", "/api/ai/render", "/api/ai/render-image", "/api/ai/copilot", "/api/ai/chat")

PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="


class ConfidentialTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        dirs = {k: os.path.join(self.tmp.name, k) for k in ("PROJ", "TRASH", "HIST")}
        for d in dirs.values():
            os.makedirs(d)
        self.paths = patch.multiple(server, **dirs)
        self.paths.start()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.worker = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.worker.start()
        self.base = f"http://127.0.0.1:{self.http.server_port}"
        self.outbound = []
        orig = urllib.request.urlopen

        def fake_urlopen(req, *a, **k):
            url = req.full_url if hasattr(req, "full_url") else str(req)
            if "127.0.0.1" in url:
                return orig(req, *a, **k)
            self.outbound.append(req)

            class R(io.BytesIO):
                def __enter__(self): return self
                def __exit__(self, *x): pass
            text = json.dumps({"reply": "ok", "headline": "ok", "title": "ok", "concept_name": "x", "buildings": []})
            return R(json.dumps({"candidates": [{"content": {"parts": [{"text": text}]}}]}).encode())

        self.net = patch("urllib.request.urlopen", side_effect=fake_urlopen)
        self.net.start()
        self.env = patch.dict(os.environ, {"SPACIO_ENABLE_CLOUD_AI": "1", "GEMINI_API_KEY": "server-test-gemini-key"})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.net.stop()
        self.http.shutdown()
        self.http.server_close()
        self.worker.join()
        self.paths.stop()
        self.tmp.cleanup()

    def request(self, path, method="GET", data=None):
        body = None if data is None else json.dumps(data).encode()
        req = urllib.request.Request(self.base + path, data=body, method=method, headers={"Content-Type": "application/json"})
        try:
            result = urllib.request.urlopen(req, timeout=5)
        except urllib.error.HTTPError as err:
            result = err
        with result:
            return result.status, json.loads(result.read() or b"{}")

    def make(self, confidential):
        code, doc = self.request("/api/projects", "POST", {"project": {"name": "P", "confidential": confidential}})
        self.assertEqual(code, 201, doc)
        return doc["id"]

    def test_confidential_project_is_refused_on_every_cloud_route(self):
        pid = self.make(True)
        for route in CLOUD_ROUTES:
            code, res = self.request(route, "POST", {"provider": "gemini", "project_id": pid, "message": "hi", "prompt": "x", "image_base64": PNG})
            self.assertEqual(code, 403, (route, res))
            self.assertIn("confidential", res["detail"])
        self.assertEqual(self.outbound, [], "nothing may leave the machine for a confidential project")

    def test_open_project_still_reaches_cloud_ai_and_key_is_not_in_the_url(self):
        pid = self.make(False)
        code, res = self.request("/api/ai/copilot", "POST", {"provider": "gemini", "project_id": pid, "metrics": {}, "question": "q"})
        self.assertEqual(code, 200, res)
        self.assertEqual(len(self.outbound), 1)
        req = self.outbound[0]
        self.assertNotIn("server-test-gemini-key", req.full_url)
        self.assertEqual(req.get_header("X-goog-api-key"), "server-test-gemini-key")

    def test_ai_render_needs_a_named_project_the_switch_and_a_real_picture(self):
        pid = self.make(False)
        send = lambda **k: self.request("/api/ai/render-image", "POST", {"image_base64": PNG, "project_id": pid, **k})[0]
        self.assertEqual(self.request("/api/ai/render-image", "POST", {"image_base64": PNG})[0], 400)
        self.assertEqual(send(image_base64="aGVsbG8="), 400)
        with patch.dict(os.environ, {"SPACIO_ENABLE_CLOUD_AI": ""}):
            self.assertEqual(send(), 403)
        self.assertEqual(self.outbound, [])
        self.assertNotEqual(self.request("/api/ai-render", "POST", {"image_base64": PNG, "project_id": pid})[0], 200, "the old unguarded route is gone")
        self.assertEqual(self.outbound, [])
        send()
        self.assertEqual(len(self.outbound), 1)

    def test_unmarking_lifts_the_lock(self):
        pid = self.make(True)
        code, doc = self.request("/api/projects/" + pid)
        doc["project"]["confidential"] = False
        code, saved = self.request("/api/projects/" + pid, "PUT", {"project": doc["project"], "base_version": doc["version"]})
        self.assertEqual(code, 200, saved)
        code, res = self.request("/api/ai/copilot", "POST", {"provider": "gemini", "project_id": pid, "metrics": {}, "question": "q"})
        self.assertEqual(code, 200, res)

    def test_bad_ids_and_bad_flag(self):
        self.assertEqual(self.request("/api/ai/chat", "POST", {"provider": "gemini", "project_id": "../etc"})[0], 400)
        self.assertEqual(self.request("/api/ai/chat", "POST", {"provider": "gemini", "project_id": "0123456789ab"})[0], 404)
        code, res = self.request("/api/projects", "POST", {"project": {"name": "P", "confidential": "yes"}})
        self.assertEqual(code, 400, res)

    def test_local_render_is_allowed_for_a_confidential_project(self):
        pid = self.make(True)
        with patch.object(server, "_render_comfyui", return_value={"ok": True, "provider": "comfyui"}):
            code, res = self.request("/api/ai/render", "POST", {"provider": "comfyui", "project_id": pid, "prompt": "x"})
        self.assertEqual(code, 200, res)
        self.assertEqual(self.outbound, [])


if __name__ == "__main__":
    unittest.main()
