"""The web version with a stand-in account service and two people, for browser tests: prints the address, runs until stopped.
Arguments: data folder, file for the list of charges, a file that makes the account service go down while it is there, and a file with
orders that is read before every answer: {"credits": {"Ana": 0}, "pro": ["Ana"], "sub": {"Ana": {"state": "past_due", "active": true}}, "fault": ["lost"], "plans": {...}}. Each order is carried out once."""
import json, os, sys, tempfile
from http.server import ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import server
from tests.tools.account_stub import Account

ARGS = sys.argv[1:] + [""] * 4
DOWN, ORDERS = ARGS[2], ARGS[3]
PEOPLE = {"tok-ana": ("a" * 32, "Ana"), "tok-ben": ("b" * 32, "Ben")}
IDS = {n: i for i, n in PEOPLE.values()}


class Ordered(Account):
    done = ""

    def answer(self, path, body):
        if ORDERS and os.path.exists(ORDERS):
            with open(ORDERS, encoding="utf-8") as f:
                text = f.read()
            if text and text != self.done:
                self.done, o = text, json.loads(text)
                self.credits.update({IDS[n]: c for n, c in o.get("credits", {}).items()})
                self.pro = {IDS[n] for n in o["pro"]} if "pro" in o else self.pro
                self.sub = {IDS[n]: s for n, s in o["sub"].items()} if "sub" in o else self.sub
                self.fault = set(o["fault"]) if "fault" in o else self.fault
                self.plans.update(o.get("plans", {}))
        if DOWN and os.path.exists(DOWN):
            return 503, {}
        return super().answer(path, body)


server.WEB = os.environ.get("TEST_WEB") or server.WEB          # a copy of the app files that a test may change
http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
http.allow_lan = True
origin = f"http://127.0.0.1:{http.server_port}"
server.HOSTED, server.DATA, server.PUBLIC_ORIGIN, server.SERVICE_KEY = True, ARGS[0] or tempfile.mkdtemp(), origin, "k" * 40
server.ACCOUNT_URL, server.ACCOUNT_INTERNAL_URL = "https://account.example.com", Ordered(PEOPLE, log=ARGS[1] or None).serve()
print(origin, flush=True)
http.serve_forever()
