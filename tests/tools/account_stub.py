"""A stand-in for the account service with its real rules: a request id is charged once, a charge can be given back once, one table of
prices. For tests only. `fault` (a set) makes it fail on purpose: down, lost (it charges, but the answer never arrives)."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LINKS = {"account": "https://account.example.com/", "plans": "https://account.example.com/pricing", "manage": "https://account.example.com/billing/portal", "contact": "https://account.example.com/contact"}


class Account:
    def __init__(self, people, credits=500, log=None):
        self.people = dict(people)                     # token -> (id, name)
        self.credits = {uid: credits for uid, _n in self.people.values()}
        self.pro, self.out, self.fault, self.sub = set(), set(), set(), {}
        self.seen, self.undone, self.charges, self.calls, self.log, self.lock = {}, set(), [], [], log, threading.Lock()
        self.plans = {"free_credits": 500, "can_subscribe": True, "default_credits": 1, "links": LINKS,
                      "plans": [{"id": "monthly", "price": "10", "currency": "USD", "per": "month"}, {"id": "yearly", "price": "100", "currency": "USD", "per": "year"}],
                      "actions": [{"app": "spacio", "action": "analysis *", "credits": 1, "en": "Study (sun, wind and others)", "ar": "دراسة (الشمس والرياح وغيرها)"},
                                  {"app": "spacio", "action": "export ifc", "credits": 1, "en": "IFC model", "ar": "نموذج IFC"},
                                  {"app": "spacio", "action": "export report_link", "credits": 1, "en": "Client report link", "ar": "رابط تقرير العميل"}]}

    def status(self, uid):
        name = next(n for i, n in self.people.values() if i == uid)
        own = self.sub.get(uid, {})
        pro = own.get("active", uid in self.pro)
        return {"user": {"id": uid, "email": f"{name.lower()}@example.com", "name": name}, "credits": self.credits[uid], "free_credits": 500, "can_run": pro or self.credits[uid] > 0,
                "subscription": {"active": pro, "status": "active" if pro else "none", "period_end": "2027-01-30T00:00:00+00:00" if pro else None, "state": "active" if pro else "none", "live": pro, "ends_at": None, **own}}

    def price(self, action):
        return next((a["credits"] for a in self.plans["actions"] if (action.startswith(a["action"][:-1]) if a["action"].endswith("*") else action == a["action"])), 1)

    def answer(self, path, body):
        with self.lock:
            self.calls.append(path)
            if "down" in self.fault:
                return 503, {}
            if path == "/internal/plans":
                return 200, self.plans
            if path == "/internal/undo-usage":
                uid, rid = body["user_id"], body["request_id"]
                back = 0 if (uid, rid) in self.undone else self.seen.get((uid, rid), (None, 0))[1]
                self.undone.add((uid, rid))
                self.credits[uid] += back
                return 200, {"refunded": back, **self.status(uid)}
            token = body.get("token")
            if token not in self.people or token in self.out:
                return 401, {"detail": "Not signed in."}
            uid, name = self.people[token]
            if path == "/internal/sign-out":
                self.out.add(token)
                return 200, {"ok": True}
            if path == "/internal/session":
                return 200, self.status(uid)
            if path != "/internal/usage":
                return 404, {}
            action, rid = body["action"], body["request_id"]
            if (uid, rid) in self.undone or self.seen.get((uid, rid), (action,))[0] != action:
                return 409, {**self.status(uid), "allowed": False, "detail": "This request was cancelled. Start the action again."}
            if (uid, rid) in self.seen:
                return 200, {**self.status(uid), "allowed": True, "charged": self.seen[(uid, rid)][1] > 0, "repeat": True}
            cost = 0 if self.status(uid)["subscription"]["active"] else self.price(action)
            if self.credits[uid] < cost:
                return 402, {**self.status(uid), "allowed": False, "needed": cost, "message": "used up", "subscribe_url": LINKS["plans"]}
            self.credits[uid] -= cost
            self.seen[(uid, rid)] = (action, cost)
            self.charges.append((name, action, cost))
            if self.log:
                with open(self.log, "a", encoding="utf-8") as f:
                    f.write(json.dumps({"who": name, "action": action}) + "\n")
            return (503, {}) if "lost" in self.fault else (200, {**self.status(uid), "allowed": True, "charged": cost > 0})

    def serve(self):
        me = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                code, out = me.answer(self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])) or b"{}"))
                b = json.dumps(out).encode()
                self.send_response(code)
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        return f"http://127.0.0.1:{self.http.server_port}"
