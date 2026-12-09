"""
Comprehensive syntax check across:
- All JS application modules in web/js
- All simulation and background workers in web/js/sim
- Inline scripts in web/index.html, web/app.html, web/login.html
- All test files in tests/
"""
import os
import re
import sys
import subprocess

def check_all_syntax():
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    web_dir = os.path.join(root_dir, 'web')
    tests_dir = os.path.join(root_dir, 'tests')

    failures = []
    checked_count = 0

    # 1. Check all .js files in web/ (excluding vendor)
    for dirpath, _, filenames in os.walk(web_dir):
        if 'vendor' in dirpath:
            continue
        for f in filenames:
            if f.endswith('.js'):
                path = os.path.join(dirpath, f)
                checked_count += 1
                cmd = ['node', '--check', '--experimental-default-type=module', path]
                r = subprocess.run(cmd, capture_output=True, text=True)
                if r.returncode != 0:
                    failures.append((f"web/{os.path.relpath(path, web_dir)}", r.stderr.strip()))

    # 2. Check inline scripts in HTML files
    for h in ('index.html', 'app.html', 'login.html'):
        h_path = os.path.join(web_dir, h)
        if not os.path.exists(h_path):
            continue
        with open(h_path, 'r', encoding='utf-8') as fh:
            content = fh.read()
        
        # Match <script ...>...</script>
        pattern = re.compile(r'<script([^>]*)>(.*?)</script>', re.DOTALL | re.IGNORECASE)
        for idx, match in enumerate(pattern.finditer(content)):
            attrs, script_body = match.group(1), match.group(2)
            if not script_body.strip():
                continue
            # Skip JSON-LD or importmap
            if 'type="importmap"' in attrs or "type='importmap'" in attrs or 'type="application/ld+json"' in attrs:
                continue
            
            checked_count += 1
            is_module = 'type="module"' in attrs or "type='module'" in attrs
            cmd = ['node', '--check']
            if is_module:
                cmd.append('--input-type=module')
            r = subprocess.run(cmd, input=script_body, capture_output=True, text=True, encoding='utf-8')
            if r.returncode != 0:
                failures.append((f"{h} inline script #{idx + 1}", r.stderr.strip()))

    # 3. Check all .mjs and .js in tests/ (excluding vendor-loader)
    for f in os.listdir(tests_dir):
        if f.endswith('.mjs') or (f.endswith('.js') and f != 'vendor-loader.mjs'):
            path = os.path.join(tests_dir, f)
            checked_count += 1
            cmd = ['node', '--check', '--experimental-default-type=module', path]
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode != 0:
                failures.append((f"tests/{f}", r.stderr.strip()))

    print(f"Total files and scripts checked: {checked_count}")
    if failures:
        print(f"Syntax failures detected: {len(failures)}")
        for name, err in failures:
            print(f"\n--- FAIL: {name} ---")
            print(err)
        return False

    print("PASS: All application modules, workers, inline scripts, and test files have valid syntax!")
    return True

if __name__ == '__main__':
    ok = check_all_syntax()
    sys.exit(0 if ok else 1)
