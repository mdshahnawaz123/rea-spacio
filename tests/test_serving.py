"""How the server sends files: compressed, confirmed by ETag (so an update is never missed) and over kept-alive connections."""
import gzip
import http.client
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import server  # noqa: E402


class ServingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="spacio_serving_")
        self.saved = server.WEB, server.PROJ, server.TRASH, server.HIST
        server.WEB, server.PROJ, server.TRASH, server.HIST = (os.path.join(self.tmp, n) for n in ("web", "p", "t", "h"))
        for d in (server.WEB, server.PROJ, server.TRASH, server.HIST):
            os.makedirs(d)
        self.put_file("export const v = 1;\n" * 200)
        self.srv = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.con = http.client.HTTPConnection("127.0.0.1", self.srv.server_port, timeout=10)

    def tearDown(self):
        self.con.close()
        self.srv.shutdown()
        self.srv.server_close()
        server.WEB, server.PROJ, server.TRASH, server.HIST = self.saved
        shutil.rmtree(self.tmp, ignore_errors=True)

    def put_file(self, text):
        with open(os.path.join(server.WEB, "a.js"), "w", encoding="utf-8") as f:
            f.write(text)

    def get(self, path, method="GET", body=None, **headers):
        self.con.request(method, path, body, headers)
        r = self.con.getresponse()
        return r, r.read()

    def test_compressed_revalidated_and_updated_at_once(self):
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip"})
        self.assertEqual((r.status, r.getheader("Content-Encoding"), r.getheader("Cache-Control")), (200, "gzip", "no-cache"))
        self.assertIn(b"v = 1", gzip.decompress(data))
        tag = r.getheader("ETag")
        sock = self.con.sock
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip", "If-None-Match": tag})
        self.assertEqual((r.status, data), (304, b""))
        self.assertIs(self.con.sock, sock)
        # same size, and even the same modification time: the content decides
        path = os.path.join(server.WEB, "a.js")
        before = os.stat(path)
        self.put_file("export const v = 2;\n" * 200)
        os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns))
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip", "If-None-Match": tag})
        self.assertEqual(r.status, 200)
        self.assertIn(b"v = 2", gzip.decompress(data))

    def test_change_is_seen_when_the_file_facts_stay_the_same(self):
        # Windows: after a change of equal length, size, times and file number can all be unchanged
        real, server._stamp = server._stamp, lambda path: (1, 1, 1, 1)
        self.addCleanup(setattr, server, "_stamp", real)
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip"})
        self.put_file("export const v = 2;\n" * 200)
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip", "If-None-Match": r.getheader("ETag")})
        self.assertEqual(r.status, 200)
        self.assertIn(b"v = 2", gzip.decompress(data))

    def test_plain_when_gzip_is_not_accepted(self):
        r, data = self.get("/a.js", **{"Accept-Encoding": "gzip;q=0"})
        self.assertIsNone(r.getheader("Content-Encoding"))
        self.assertTrue(data.startswith(b"export const v = 1"))

    def test_project_answers_follow_saves(self):
        headers = {"Content-Type": "application/json"}
        r, data = self.get("/api/projects", "POST", json.dumps({"project": {"name": "A", "note": "A" * 3000}}), **headers)
        self.assertEqual((r.status, r.getheader("Connection")), (201, "close"))
        pid = json.loads(data)["id"]
        for version in (1, 2):
            r, data = self.get(f"/api/projects/{pid}", **{"Accept-Encoding": "gzip"})
            doc = json.loads(gzip.decompress(data))
            self.assertEqual(doc["version"], version)
            self.assertEqual(json.loads(self.get(f"/api/projects/{pid}/version")[1])["version"], version)
            doc["project"]["note"] = "B" * 3000
            r, _ = self.get(f"/api/projects/{pid}", "PUT", json.dumps({"base_version": version, "project": doc["project"]}), **headers)
            self.assertEqual(r.status, 200)
        r, data = self.get(f"/api/projects/{pid}", "PUT", json.dumps({"base_version": 1}), **headers)
        self.assertEqual((r.status, json.loads(data)["current"]["project"]["note"]), (409, "B" * 3000))
        self.assertEqual(len(json.loads(self.get(f"/api/projects/{pid}/history")[1])), 3)


if __name__ == "__main__":
    unittest.main()
