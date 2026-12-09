"""Isolated audit: temporary project storage, no real provider or GPU requests."""
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from http.server import ThreadingHTTPServer
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'tests'))
import server
import test_backend

def filtered(suite):
    out = unittest.TestSuite()
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            out.addTests(filtered(item))
        elif 'test_expo_generative_endpoint' not in item.id():
            out.addTest(item)
    return out

def request(base, path, method='GET', data=None, headers=None):
    req = urllib.request.Request(base + path, method=method,
        data=None if data is None else json.dumps(data).encode(),
        headers={'Content-Type':'application/json', **(headers or {})})
    try:
        res = urllib.request.urlopen(req, timeout=10)
    except urllib.error.HTTPError as err:
        res = err
    with res:
        raw=res.read()
        return res.status, json.loads(raw) if res.headers.get_content_type()=='application/json' else None

with patch.dict(os.environ, {'SPACIO_ENABLE_CLOUD_AI':'0'}, clear=True), \
     patch.object(server, '_is_comfyui_online', return_value=(False,None,None)):
    if '--serve' not in sys.argv:
        result=unittest.TextTestRunner(verbosity=1).run(filtered(unittest.defaultTestLoader.loadTestsFromModule(test_backend)))
        if not result.wasSuccessful():
            sys.exit(1)
    with tempfile.TemporaryDirectory(prefix='spacio_full_audit_') as td:
        paths={key:str(Path(td)/key.lower()) for key in ['PROJ','TRASH','HIST','CLIMATE']}
        for p in paths.values():
            Path(p).mkdir()
        with patch.multiple(server, **paths):
            http=ThreadingHTTPServer(('127.0.0.1',8792 if '--serve' in sys.argv else 0),server.Handler)
            worker=threading.Thread(target=http.serve_forever,daemon=True)
            worker.start()
            base=f'http://127.0.0.1:{http.server_port}'
            try:
                good=json.loads((ROOT/'docs/full-audit-browser-fixture-2026-10-28.json').read_text())
                code, doc=request(base,'/api/projects','POST',{'project':good})
                bad_code,bad=request(base,'/api/projects','POST',{'project':{'name':'Audit invalid empty plot','site':{'plot':[]}}})
                report={'createdProject':doc['id'],'createdStatus':code,'noCredentialReadStatus':request(base,'/api/projects/'+doc['id'])[0],
                    'crossOriginWriteStatus':request(base,'/api/projects','POST',{'name':'Should be blocked'},{'Origin':'https://evil.example'})[0],
                    'badHostStatus':request(base,'/api/projects',headers={'Host':'evil.example'})[0],
                    'cloudDisabledStatus':request(base,'/api/ai/chat','POST',{'prompt':'synthetic audit'})[0],
                    'invalidEmptyPlotAcceptedStatus':bad_code,'invalidEmptyPlotProject':bad.get('id'),
                    'headersImplemented':['X-Content-Type-Options','Referrer-Policy'],
                    'schemaDirect':{name:server._validate_project_document(p) for name,p in {
                        'negativeHeight':{'alternatives':[{'masses':[{'floors':2,'ftf':-4,'base':0}]}]},
                        'selfIntersectingPlot':{'site':{'plot':[[0,0],[10,10],[0,10],[10,0]]}},
                        'badFrontEdges':{'site':{'frontEdges':'bad'}},
                        'unboundedSiteCoordinates':{'site':{'plot':[[0,0],[1e25,0],[1e25,1e25]]}}
                    }.items()}}
                (ROOT/'docs/full-audit-backend-probes-2026-10-28.json').write_text(json.dumps(report,indent=2))
                print(json.dumps(report),flush=True)
                if '--serve' in sys.argv:
                    print('ISOLATED_BROWSER_SERVER_READY '+base,flush=True)
                    threading.Event().wait()
            finally:
                http.shutdown()
                http.server_close()
                worker.join()
