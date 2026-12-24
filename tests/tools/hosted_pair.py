"""The web version with a stand-in account service and two people, for browser tests: prints the address, runs until stopped."""
import json, os, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
import server

NAMES = {"tok-ana": ("a" * 32, "Ana"), "tok-ben": ("b" * 32, "Ben")}


class Account(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        uid, name = NAMES.get(body.get("token"), (None, None))
        out = json.dumps({"user": {"id": uid, "email": None, "name": name}, "credits": 500, "allowed": True, "subscription": {"active": False}} if uid else {}).encode()
        self.send_response(200 if uid else 401); self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out)


acct = ThreadingHTTPServer(("127.0.0.1", 0), Account)
threading.Thread(target=acct.serve_forever, daemon=True).start()
http = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
http.allow_lan = True
origin = f"http://127.0.0.1:{http.server_port}"
server.HOSTED, server.DATA, server.PUBLIC_ORIGIN, server.SERVICE_KEY = True, sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(), origin, "k" * 40
server.ACCOUNT_URL, server.ACCOUNT_INTERNAL_URL = "https://account.example.com", f"http://127.0.0.1:{acct.server_port}"
print(origin, flush=True)
http.serve_forever()
