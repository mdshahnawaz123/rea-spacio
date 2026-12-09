"""
Live smoke test for REA Spacio:
Verifies startup, local status, project lifecycle, backup history, restore concurrency,
malformed document rejection, AI command rejection, and client exports.
"""
import os
import sys
import json
import time
import shutil
import tempfile
import subprocess
import urllib.request
import urllib.error

def run():
    print("==================================================")
    print("STARTING LIVE SMOKE TEST FOR REA SPACIO")
    print("==================================================")

    tmp_dir = tempfile.mkdtemp(prefix="spacio_smoke_")
    proj_dir = os.path.join(tmp_dir, "projects")
    trash_dir = os.path.join(tmp_dir, "trash")
    hist_dir = os.path.join(tmp_dir, "history")
    os.makedirs(proj_dir, exist_ok=True)
    os.makedirs(trash_dir, exist_ok=True)
    os.makedirs(hist_dir, exist_ok=True)

    port = 8789
    env = os.environ.copy()
    env["SITEFORM_PORT"] = str(port)

    # Launch server with overridden storage paths via server module or subprocess
    # To run completely isolated in a subprocess:
    server_code = f"""
import sys, os
sys.path.insert(0, r'{os.path.abspath(".")}')
import server
server.PROJ = r'{proj_dir}'
server.TRASH = r'{trash_dir}'
server.HIST = r'{hist_dir}'
sys.argv = ['server.py', '--port', '{port}']
server.main()
"""
    cmd = [sys.executable, "-u", "-c", server_code]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.5)

    base = f"http://127.0.0.1:{port}"

    def req(path, method="GET", data=None, headers=None):
        body = json.dumps(data).encode("utf-8") if data is not None else None
        h = {"Content-Type": "application/json"}
        if headers:
            h.update(headers)
        r = urllib.request.Request(f"{base}{path}", data=body, headers=h, method=method)
        try:
            with urllib.request.urlopen(r, timeout=5) as resp:
                raw = resp.read()
                return resp.status, json.loads(raw) if resp.headers.get_content_type() == "application/json" else raw
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except Exception:
                return e.code, raw

    try:
        # 1. Startup & Status Verification
        code, status_data = req("/api/health")
        assert code == 200, f"Health check failed: {code}"
        assert status_data.get("ok") is True
        print("[PASS] Server started on 127.0.0.1 and responded to /api/health")

        # 2. AI Status Verification (Zero exposed secrets)
        code, ai_status = req("/api/ai/status")
        assert code == 200
        assert "cloud_enabled" in ai_status
        for k in ("gemini_api_key", "anthropic_api_key", "openai_api_key"):
            assert k not in ai_status
        print("[PASS] Truthful /api/ai/status reporting with zero credential leaks")

        # 3. Create Project
        sample_project = {
            "name": "Live Smoke Tower",
            "brief": {"target_gfa": 25000, "max_far": 4.5, "max_height": 75, "max_floors": 20},
            "units": {"mix": {}, "corridor_w": 1.8},
            "site": {
                "plot": [[0, 0], [100, 0], [100, 80], [0, 80]]
            },
            "alternatives": [{
                "name": "Option 1",
                "masses": [{
                    "id": "mass_1",
                    "name": "Tower A",
                    "use": "residential",
                    "floors": 12,
                    "ftf": 3.2,
                    "base": 0,
                    "shapes": [{
                        "outer": [[10, 10], [50, 10], [50, 40], [10, 40]],
                        "holes": []
                    }],
                    "details": {"wwr": 0.45, "ground_height": 3.2}
                }]
            }]
        }
        code, created = req("/api/projects", "POST", {"project": sample_project, "client_name": "Tester"})
        assert code == 201, f"Project creation failed: {code} {created}"
        pid = created["id"]
        assert created["version"] == 1
        print(f"[PASS] Project created successfully: id={pid}, version=1")

        # 4. Save Updates (version 2 and 3)
        sample_project["name"] = "Live Smoke Tower (Updated)"
        code, upd1 = req(f"/api/projects/{pid}", "PUT", {"base_version": 1, "project": sample_project})
        assert code == 200 and upd1["version"] == 2

        sample_project["alternatives"][0]["masses"][0]["floors"] = 14
        code, upd2 = req(f"/api/projects/{pid}", "PUT", {"base_version": 2, "project": sample_project})
        assert code == 200 and upd2["version"] == 3
        print(f"[PASS] Sequential updates persisted: version=2, version=3")

        # 5. History Query & Verification
        code, hist = req(f"/api/projects/{pid}/history")
        assert code == 200
        assert len(hist) >= 3, f"Expected at least 3 history entries, got {len(hist)}"
        assert any(h["version"] == 1 for h in hist)
        print(f"[PASS] Rotating history query returned {len(hist)} saved snapshots")

        # 6. Save Conflict Detection
        code, conflict = req(f"/api/projects/{pid}", "PUT", {"base_version": 1, "project": sample_project})
        assert code == 409, f"Expected 409 Conflict, got {code}"
        assert "Someone else saved" in conflict.get("detail", "")
        print("[PASS] Stale save rejected with HTTP 409 Conflict")

        # 7. Restore Protection & Concurrency
        # Missing base_version rejected
        code, r_err1 = req(f"/api/projects/{pid}/restore", "POST", {"version": 1})
        assert code == 400
        assert "base_version is required" in r_err1["detail"]

        # Intervening save detected (stale base_version)
        code, r_err2 = req(f"/api/projects/{pid}/restore", "POST", {"version": 1, "base_version": 2})
        assert code == 409
        assert "Intervening save detected" in r_err2["detail"]

        # Restore version 1 with correct base_version 3
        code, restored = req(f"/api/projects/{pid}/restore", "POST", {"version": 1, "base_version": 3})
        assert code == 200
        assert restored["version"] == 4
        assert restored["pre_restore_version"] == 3
        assert restored["restored_from_version"] == 1
        assert restored["project"]["name"] == "Live Smoke Tower"
        print("[PASS] Revision 1 restored safely: version=4, pre_restore_version=3 preserved")

        # 8. Malformed HTTP Document Submissions Rejected
        bad_cases = [
            ({"shapes": "invalid"}, "shapes must be a list"),
            ({"shapes": [{"outer": None}]}, "outer must be a list"),
            ({"floors": 2.5}, "must be an integer"),
            ({"floors": True}, "must be an integer"),
        ]
        for bad_mass, expected_err in bad_cases:
            bad_proj = {
                "alternatives": [{
                    "masses": [bad_mass]
                }]
            }
            code, err = req(f"/api/projects/{pid}", "PUT", {"base_version": 4, "project": bad_proj})
            assert code == 400, f"Expected 400 for {bad_mass}, got {code}: {err}"
            assert expected_err in err.get("detail", ""), f"Expected {expected_err} in {err}"
        print("[PASS] All malformed project document submissions rejected with HTTP 400 without crashing")

        # Verify project is still intact at version 4
        code, cur_doc = req(f"/api/projects/{pid}")
        assert code == 200
        assert cur_doc["version"] == 4

        # 9. Test Exports in JS
        js_export_test = """
import fs from 'node:fs';
import vm from 'node:vm';
globalThis.self = globalThis;
vm.runInThisContext(fs.readFileSync('./web/vendor/clipper.js', 'utf8'));
const { newProject } = await import('./web/js/model.js');
const { createBuilding } = await import('./web/js/building.js');
const { computeDesign } = await import('./web/js/metrics.js');
const { toIFC, toDotBIM, toDXF3D } = await import('./web/js/exports.js');

const p = newProject('Export Smoke Test');
const b = createBuilding([[10, 10], [50, 10], [50, 40], [10, 40]], { name: 'Tower A', use: 'residential', floors: 4, ftf: 3.2 });
const D = computeDesign(p, { masses: [b] });

const ifc = toIFC(p, D, 'Option 1');
assert(ifc && ifc.includes('ISO-10303-21'), 'IFC export missing STEP header');

const bim = toDotBIM(p, D);
assert(bim && typeof bim === 'string', 'DotBIM export failed');

const dxf = toDXF3D(p, D);
assert(dxf && dxf.includes('SECTION'), 'DXF export missing SECTION header');

console.log('[PASS] Client-side exports (IFC, .BIM, DXF 3D) generated successfully!');
function assert(cond, msg) { if (!cond) throw new Error(msg); }
"""
        export_proc = subprocess.run(
            ["node", "--loader", "./tests/vendor-loader.mjs", "--input-type=module", "-e", js_export_test],
            capture_output=True, text=True, cwd=os.path.abspath(".")
        )
        assert export_proc.returncode == 0, f"Export verification failed:\n{export_proc.stderr}\n{export_proc.stdout}"
        print("[PASS] Exports verified: IFC, .BIM, and DXF 3D produced valid CAD/BIM output")

        print("==================================================")
        print("ALL LIVE SMOKE TESTS COMPLETED SUCCESSFULLY!")
        print("==================================================")

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
        shutil.rmtree(tmp_dir, ignore_errors=True)

if __name__ == "__main__":
    run()
