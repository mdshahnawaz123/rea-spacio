"""The privacy page of the website (masterplan_twin: platform/account/app/privacy.py) states these facts about ArchiTwin Concept.
When one of these tests fails, the page is no longer true: change the page together with the code."""
import os
import re
import unittest

import server

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return f.read()


class PrivacyFacts(unittest.TestCase):
    def test_how_long_things_are_kept(self):
        code = read("server.py")
        self.assertEqual(server.TRASH_DAYS, 30)
        self.assertIn("while len(snaps) > 20", code)                                             # up to 20 versions
        self.assertIn("await build(), 30)", read("web", "js", "share-panel.js"))                 # a client link ends after 30 days
        gone = code[code.index("def do_DELETE"):code.index("class LimitedServer")]
        self.assertNotRegex(gone, r"_hist|rmtree", "earlier versions stay when a project is deleted")

    def test_who_receives_data(self):
        self.assertEqual([re.sub(r"^https://([^/]+).*", r"\1", u) for u in (server.NOMINATIM, *server.OVERPASS, server.ELEVATION, server.ARCHIVE)],
                         ["nominatim.openstreetmap.org", "overpass-api.de", "overpass.kumi.systems", "api.open-meteo.com", "archive-api.open-meteo.com"])
        self.assertIn("/api/ai/", server.HOSTED_OFF, "no AI in the web version")
        asked = set()
        for f in os.listdir(os.path.join(ROOT, "web", "js")):
            if f.endswith(".js") and f not in ("plants-uae.js", "code-rules.js"):                 # sources a person can open, nothing is loaded from them
                asked |= set(re.findall(r"https://([a-z0-9.-]+\.[a-z]+)", read("web", "js", f)))
        self.assertLessEqual(asked, {"tile.openstreetmap.org", "www.openstreetmap.org", "account.reaspacio.duckdns.org"}, "the browser asks a new address: name it on the page")

    def test_no_tracking_and_no_request_log(self):
        pages = read("web", "app.html") + read("web", "index.html")
        self.assertNotRegex(pages, r"googletagmanager|google-analytics|gtag\(|plausible|matomo|hotjar|segment\.com|clarity\.ms")
        self.assertNotRegex(pages, r'<script[^>]+src="https?://')
        self.assertIn('if os.environ.get("SITEFORM_LOG")', read("server.py"))
        self.assertNotRegex(read("server.py"), r'send_header\("Set-Cookie"', "ArchiTwin Concept sets no cookie of its own")


if __name__ == "__main__":
    unittest.main()
