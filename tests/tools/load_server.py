"""Server load check: 20 people load a project, save it, poll presence, list their links and open a 6-page shared report.

    python3 tests/tools/load_server.py [--users 20] [--doc-kb 1500] [--page-kb 700] [--root DIR]

Starts server.py in hosted mode with a stand-in account service and a temporary data folder. Prints times,
bytes on the wire and the server's peak memory (VmHWM, Linux only)."""
import argparse
import base64
import collections
import http.client
import json
import os
import random
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ap = argparse.ArgumentParser()
ap.add_argument("--users", type=int, default=20)
ap.add_argument("--rounds", type=int, default=3)
ap.add_argument("--doc-kb", type=int, default=1500)
ap.add_argument("--page-kb", type=int, default=700)
ap.add_argument("--root", default=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
a = ap.parse_args()


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Account(BaseHTTPRequestHandler):
    def do_POST(self):
        token = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["token"]
        body = json.dumps({"user": {"id": f"{int(token[1:]):032x}", "name": token}, "credits": 9, "allowed": True}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


account = ThreadingHTTPServer(("127.0.0.1", 0), Account)
account.request_queue_size = 64
threading.Thread(target=account.serve_forever, daemon=True).start()
port, data = free_port(), tempfile.mkdtemp(prefix="spacio_load_")
base = f"http://127.0.0.1:{port}"
env = {**os.environ, "SPACIO_DATA_DIR": data, "SPACIO_HOSTED": "1", "SPACIO_PUBLIC_ORIGIN": base, "PORT": str(port),
       "ACCOUNT_URL": f"http://127.0.0.1:{account.server_port}", "ACCOUNT_SERVICE_KEY": "k" * 40}
server = subprocess.Popen([sys.executable, "server.py"], cwd=a.root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

times, wire, errors, lock = collections.defaultdict(list), collections.Counter(), [], threading.Lock()


def call(kind, method, path, token=None, body=None):
    headers = {"Accept-Encoding": "gzip"}
    if token:
        headers["Cookie"] = "rea_session=" + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    t = time.perf_counter()
    for attempt in range(2):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
        try:
            c.request(method, path, body, headers)
            r = c.getresponse()
            raw = r.read()
            break
        except (OSError, http.client.HTTPException) as e:
            if attempt:
                with lock:
                    errors.append(f"{kind}: {type(e).__name__}")
                return 0, b""
        finally:
            c.close()
    with lock:
        times[kind].append((time.perf_counter() - t) * 1000)
        wire[kind] += len(raw)
        if r.status >= 400:
            errors.append(f"{kind}: {r.status} {raw[:100]!r}")
    if r.getheader("Content-Encoding") == "gzip":
        import gzip
        raw = gzip.decompress(raw)
    return r.status, raw


def project(kb):
    """A project of about this size: many buildings in several options, the way a large design is stored."""
    masses, alts, rnd = [], [], random.Random(1)
    mass = lambda i: {"id": f"m{i}", "name": f"Building {i}", "use": "residential", "floors": 9, "h": 3.2, "base": 0, "rot": 0,
                      "footprint": [[round(rnd.uniform(0, 200), 3), round(rnd.uniform(0, 200), 3)] for _ in range(12)]}
    i = 0
    while len(json.dumps(alts)) < kb * 1024:
        alts.append({"id": f"a{len(alts)}", "name": "Option", "masses": [mass(i + k) for k in range(40)]})
        i += 40
    return {"name": "Load test", "site": {"address": "Dubai"}, "alternatives": alts}


def page(kb):
    picture = base64.b64encode(random.Random(2).randbytes(kb * 768)).decode()
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210"><image width="297" height="210" '
            f'href="data:image/jpeg;base64,{picture}"/></svg>')


def peak_mb():
    try:
        with open(f"/proc/{server.pid}/status") as f:
            return {k: int(v.split()[0]) // 1024 for k, v in (line.split(":", 1) for line in f) if k in ("VmHWM", "VmRSS")}
    except OSError:
        return {}


try:
    for _ in range(100):
        try:
            socket.create_connection(("127.0.0.1", port), 0.2).close()
            break
        except OSError:
            time.sleep(0.1)
    doc, pages = project(a.doc_kb), [page(a.page_kb) for _ in range(6)]
    people = []
    for u in range(a.users):
        tk = f"t{u + 1}"
        pid = json.loads(call("setup", "POST", "/api/projects", tk, json.dumps({"project": doc}))[1])["id"]
        share = json.loads(call("setup", "POST", "/api/shares", tk, json.dumps({"project_id": pid, "title": "Study", "pages": pages}))[1])
        people.append((tk, pid, share["token"]))
    print("peak after setup (one at a time):", peak_mb())
    times.clear()
    wire.clear()

    def person(tk, pid, share):
        version = 1
        for _ in range(a.rounds):
            call("list", "GET", "/api/projects", tk)
            d = json.loads(call("load", "GET", f"/api/projects/{pid}", tk)[1])
            for _ in range(5):
                call("poll", "GET", f"/api/projects/{pid}/version", tk)
            s, out = call("save", "PUT", f"/api/projects/{pid}", tk, json.dumps({"base_version": d["version"], "project": d["project"]}))
            call("history", "GET", f"/api/projects/{pid}/history", tk)
            call("shares", "GET", "/api/shares", tk)
            call("open link", "GET", f"/s/{share}")
            for n in range(1, 7):
                call("link page", "GET", f"/s/{share}/{n}.svg")

    started = time.perf_counter()
    threads = [threading.Thread(target=person, args=p) for p in people]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    total = time.perf_counter() - started
    print(f"{a.users} users x {a.rounds} rounds, project {len(json.dumps(doc)) // 1024} KB, link 6 x {a.page_kb} KB: {total:.1f} s")
    print(f"{'request':10} {'count':>6} {'median ms':>10} {'p95 ms':>8} {'MB on wire':>11}")
    for k, v in times.items():
        v.sort()
        print(f"{k:10} {len(v):6} {v[len(v) // 2]:10.0f} {v[int(len(v) * .95)]:8.0f} {wire[k] / 1048576:11.1f}")
    print("server memory MB:", peak_mb())
    hist = [os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(os.path.join(data, "users")) if "history" in r for f in fs]
    print(f"history: {len(hist)} snapshots, {sum(hist) // 1048576} MB on disk")
    print("errors:", len(errors), collections.Counter(errors).most_common(4))
finally:
    server.kill()
    account.shutdown()
    shutil.rmtree(data, ignore_errors=True)
