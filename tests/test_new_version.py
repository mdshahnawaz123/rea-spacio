"""Phase 7: the server says which version of the app it gives out, and pages of the web version carry it. The desktop version does not."""
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest import mock

import server
from tests.tools.account_stub import Account

ANA = "a" * 32


class NewVersion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.http.allow_lan = True
        self.base = f"http://127.0.0.1:{self.http.server_port}"
        self.p = [mock.patch.multiple(server, DATA=self.tmp.name, HOSTED=True, PUBLIC_ORIGIN=self.base, SERVICE_KEY="k" * 40, ACCOUNT_URL="https://account.example.com",
                                      ACCOUNT_INTERNAL_URL=Account({"tok-ana": (ANA, "Ana")}).serve())]
        for p in self.p:
            p.start()
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        for p in self.p:
            p.stop()
        self.tmp.cleanup()

    def get(self, path, token=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.http.server_port, timeout=20)
        c.request("GET", path, headers={**({"Cookie": f"rea_session={token}"} if token else {}), **headers})
        r = c.getresponse()
        out = r.status, r.read().decode("utf-8", "replace"), dict(r.getheaders())
        c.close()
        return out

    def test_a_changed_file_changes_the_version(self):
        web = os.path.join(self.tmp.name, "web")
        os.makedirs(os.path.join(web, "js"))
        path = os.path.join(web, "js", "a.js")
        ids = []
        with mock.patch.object(server, "WEB", web), mock.patch.dict(server._build, {"stamp": None, "id": "", "looked": 0.0}):
            for text, other in (("one", None), ("one", None), ("two", None), ("two", "b.js"), ("one", "")):
                with open(path, "w", encoding="utf-8") as f:
                    f.write(text)
                if other:
                    open(os.path.join(web, "js", other), "w").close()
                elif other == "":
                    os.remove(os.path.join(web, "js", "b.js"))
                server._build["looked"] = -99.0
                ids.append(server._build_id())
        self.assertEqual(ids[0], ids[1], "only written again, not changed")
        self.assertEqual(len({*ids[1:4]}), 3)
        self.assertEqual(ids[4], ids[0], "the same files again are the same version")
        self.assertRegex(ids[0], r"^[0-9a-f]{16}$")

    def test_everybody_may_ask_and_the_pages_carry_it(self):
        code, text, head = self.get("/api/version")
        self.assertEqual(code, 200, "also signed out: an old tab must hear it")
        build = json.loads(text)["build"]
        self.assertEqual(set(json.loads(text)), {"build"})
        self.assertIn("no-cache", head["Cache-Control"])
        for page in ("/", "/app.html"):
            code, text, head = self.get(page, "tok-ana")
            self.assertEqual((code, text.count(f'<meta name="app-build" content="{build}">')), (200, 1), page)
            self.assertEqual(self.get(page, "tok-ana", **{"If-None-Match": head["ETag"]})[0], 304)
        with mock.patch.dict(server._build, {"id": "0123456789abcdef", "looked": server.time.monotonic() + 99}):
            code, text, _h = self.get("/app.html", "tok-ana", **{"If-None-Match": head["ETag"]})
            self.assertEqual(code, 200, "a new version is never answered with the old page")
            self.assertIn('content="0123456789abcdef"', text)

    def test_the_desktop_version_does_not_ask(self):
        with mock.patch.object(server, "HOSTED", False):
            self.assertNotIn("app-build", self.get("/app.html")[1])


if __name__ == "__main__":
    unittest.main()
