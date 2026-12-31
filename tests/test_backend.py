import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
import server
import ai_adapters


class BackendTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.proj_dir = os.path.join(self.tmp.name, 'projects')
        self.trash_dir = os.path.join(self.tmp.name, 'trash')
        self.hist_dir = os.path.join(self.tmp.name, 'history')
        os.makedirs(self.proj_dir, exist_ok=True)
        os.makedirs(self.trash_dir, exist_ok=True)
        os.makedirs(self.hist_dir, exist_ok=True)
        self.paths = patch.multiple(server, PROJ=self.proj_dir, TRASH=self.trash_dir, HIST=self.hist_dir)
        self.paths.start()
        self.http = ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        self.worker = threading.Thread(target=self.http.serve_forever, daemon=True)
        self.worker.start()
        self.base = f'http://127.0.0.1:{self.http.server_port}'

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        self.worker.join()
        self.paths.stop()
        self.tmp.cleanup()

    def request(self, path, method='GET', data=None, headers=None):
        body = None if data is None else json.dumps(data).encode()
        req = urllib.request.Request(self.base + path, data=body, method=method,
                                     headers={'Content-Type': 'application/json', **(headers or {})})
        try:
            result = urllib.request.urlopen(req, timeout=5)
        except urllib.error.HTTPError as err:
            result = err
        with result:
            raw = result.read()
            return result.status, json.loads(raw) if result.headers.get_content_type() == 'application/json' else raw

    def test_project_lifecycle_and_conflict(self):
        # 1. Project creation
        code, doc = self.request('/api/projects', 'POST', {'project': {'name': 'Regression'}})
        self.assertEqual(code, 201)
        pid = doc['id']
        route = '/api/projects/' + pid
        self.assertEqual(self.request(route)[1]['project']['name'], 'Regression')

        # 2. Stale update protection: missing base_version must return 400 unless force=True
        code_no_ver, err_no_ver = self.request(route, 'PUT', {'project': {'name': 'No Version'}})
        self.assertEqual(code_no_ver, 400)
        self.assertIn('base_version is required', err_no_ver['detail'])

        # 3. Successful update with valid base_version
        code_upd, res_upd = self.request(route, 'PUT', {'base_version': 1, 'project': {'name': 'Updated V2'}})
        self.assertEqual(code_upd, 200)
        self.assertEqual(res_upd['version'], 2)

        # 4. Conflict detection: stale base_version returns 409
        code_conflict, res_conflict = self.request(route, 'PUT', {'base_version': 1, 'project': {'name': 'Stale'}})
        self.assertEqual(code_conflict, 409)
        self.assertIn('Someone else saved this project', res_conflict['detail'])

        # 5. Explicit force overwrite bypasses conflict
        code_force, res_force = self.request(route, 'PUT', {'force': True, 'project': {'name': 'Forced V3'}})
        self.assertEqual(code_force, 200)
        self.assertEqual(res_force['version'], 3)

        # 6. Schema validation: non-finite geometry or invalid types rejected
        bad_doc = {'project': {'name': 'Bad', 'site': {'plot': 'invalid-not-a-list'}}}
        code_bad_geom, err_bad_geom = self.request(route, 'PUT', {'base_version': 3, **bad_doc})
        self.assertEqual(code_bad_geom, 400)
        self.assertIn('site.plot must be a list', err_bad_geom['detail'])

        # Verify document validator catches invalid types and non-finite values directly
        self.assertIn('non-finite coordinates', server._validate_project_document({'site': {'plot': [[0, 0], [10, float('nan')]]}}))
        self.assertIn('must be a finite number', server._validate_project_document({'brief': {'max_far': float('inf')}}))
        self.assertIn('has non-finite floors', server._validate_project_document({'alternatives': [{'masses': [{'floors': 'ten'}]}]}))

        # 7. Recovery history: verify snapshots were written and can be restored
        code_hist, hist_list = self.request(route + '/history')
        self.assertEqual(code_hist, 200)
        self.assertGreaterEqual(len(hist_list), 2)
        versions_in_hist = [h['version'] for h in hist_list]
        self.assertIn(1, versions_in_hist)

        # Restore without base_version must return 400 unless force=True
        code_no_base, err_no_base = self.request(route + '/restore', 'POST', {'version': 1})
        self.assertEqual(code_no_base, 400)
        self.assertIn('base_version is required to restore', err_no_base['detail'])

        # Restore with stale base_version (intervening save) returns 409 Conflict
        code_stale, err_stale = self.request(route + '/restore', 'POST', {'version': 1, 'base_version': 2})
        self.assertEqual(code_stale, 409)
        self.assertIn('Intervening save detected', err_stale['detail'])

        # Restore with correct current base_version (3) succeeds
        code_restore, restored_doc = self.request(route + '/restore', 'POST', {'version': 1, 'base_version': 3})
        self.assertEqual(code_restore, 200)
        self.assertEqual(restored_doc['project']['name'], 'Regression')
        self.assertEqual(restored_doc['version'], 4)
        self.assertEqual(restored_doc['pre_restore_version'], 3)
        self.assertEqual(restored_doc['restored_from_version'], 1)

        # 8. Duplicate, presence, and deletion
        self.assertEqual(self.request(route + '/duplicate', 'POST', {})[0], 201)
        self.assertEqual(self.request(route + '/presence', 'POST', {'client': 'test'})[0], 200)
        self.assertEqual(self.request(route, 'DELETE')[0], 200)
        self.assertEqual(self.request(route)[0], 404)

    def test_trash_listing_and_restoration(self):
        c, proj = self.request('/api/projects', 'POST', {'name': 'Trash Test Project'})
        self.assertEqual(c, 201)
        pid = proj['id']

        c, tr = self.request('/api/trash')
        self.assertEqual(c, 200)
        self.assertEqual(len([x for x in tr if x['id'] == pid]), 0)

        c, del_res = self.request(f'/api/projects/{pid}', 'DELETE')
        self.assertEqual(c, 200)
        self.assertTrue(del_res.get('ok'))

        self.assertEqual(self.request(f'/api/projects/{pid}')[0], 404)

        c, tr = self.request('/api/trash')
        self.assertEqual(c, 200)
        matching = [x for x in tr if x['id'] == pid]
        self.assertEqual(len(matching), 1)
        trash_id = matching[0]['trash_id']
        self.assertIn(pid, trash_id)

        c, restore_res = self.request(f'/api/trash/{trash_id}/restore', 'POST')
        self.assertEqual(c, 200)
        self.assertTrue(restore_res.get('ok'))

        c, doc = self.request(f'/api/projects/{pid}')
        self.assertEqual(c, 200)
        self.assertEqual(doc['project']['name'], 'Trash Test Project')

        c, tr = self.request('/api/trash')
        self.assertEqual(c, 200)
        self.assertEqual(len([x for x in tr if x['id'] == pid]), 0)

        self.assertEqual(self.request(f'/api/trash/{trash_id}/restore', 'POST')[0], 404)

    def test_security_and_bad_inputs(self):
        self.assertEqual(self.request('/api/projects', 'POST', {}, {'Origin': 'https://evil.example'})[0], 403)
        self.assertEqual(self.request('/api/projects', headers={'Host': 'evil.example'})[0], 403)
        self.assertEqual(self.request('/api/projects', 'POST', [1])[0], 400)
        self.assertEqual(self.request('/api/projects', 'POST', {'project': [1]})[0], 400)
        self.assertEqual(self.request('/api/osm', 'POST', {'south': 10, 'north': 9, 'west': 10, 'east': 11})[0], 400)
        self.assertEqual(self.request('/api/climate?lat=nan&lon=55&year=2023')[0], 400)
        self.assertEqual(self.request('/api/climate?lat=25&lon=55&year=bad')[0], 400)
        self.assertEqual(self.request('/ai_adapters.py')[0], 404)
        self.assertEqual(self.request('/.env')[0], 404)
        self.assertEqual(self.request('/api/ai/advice', 'POST', {})[0], 404)
        self.assertEqual(self.request('/js/app.js')[0], 200)

    def test_status_never_exposes_keys(self):
        with patch.dict(os.environ, {'OPENAI_API_KEY': 'SECRET_TEST_KEY', 'SPACIO_ENABLE_CLOUD_AI': '1'}):
            code, result = self.request('/api/ai/status')
        self.assertEqual(code, 200)
        self.assertTrue(result['openai']['configured'])
        self.assertTrue(result['openai']['enabled'])
        self.assertNotIn('SECRET_TEST_KEY', json.dumps(result))

    def test_cloud_ai_boundary_enforcement(self):
        # When SPACIO_ENABLE_CLOUD_AI is not '1', ALL cloud AI routes return 403 Forbidden with zero outbound calls!
        with patch.dict(os.environ, {'SPACIO_ENABLE_CLOUD_AI': '0'}, clear=True):
            self.assertEqual(self.request('/api/ai/optimize', 'POST', {'provider': 'gemini'})[0], 403)
            self.assertEqual(self.request('/api/ai/redraw', 'POST', {'provider': 'gemini'})[0], 403)
            self.assertEqual(self.request('/api/ai/copilot', 'POST', {'provider': 'gemini'})[0], 403)
            self.assertEqual(self.request('/api/ai/chat', 'POST', {'provider': 'claude', 'message': 'hello'})[0], 403)
            # Cloud render returns 403
            self.assertEqual(self.request('/api/ai/render', 'POST', {'provider': 'openai'})[0], 403)

    def test_ai_optimize_endpoint(self):
        fake_decision = {
            'best_candidate_index': 0,
            'recommended_typology': 'courtyard',
            'optimal_parameters': {'bar_depth': 16, 'bar_spacing': 20, 'setback': 4},
            'architectural_reasoning': 'Courtyard fits the 8800 m2 rectangular boundary best.'
        }
        gemini_resp = {'candidates': [{'content': {'parts': [{'text': json.dumps(fake_decision)}]}}]}
        orig_urlopen = urllib.request.urlopen
        def selective_urlopen(req, *args, **kwargs):
            url = req.full_url if hasattr(req, 'full_url') else str(req)
            if '127.0.0.1' in url:
                return orig_urlopen(req, *args, **kwargs)
            class FakeResp(io.BytesIO):
                def __enter__(self): return self
                def __exit__(self, *a): pass
            return FakeResp(json.dumps(gemini_resp).encode())

        env = {'SPACIO_ENABLE_CLOUD_AI': '1', 'GEMINI_API_KEY': 'server-test-gemini-key'}
        with patch.dict(os.environ, env), patch('urllib.request.urlopen', side_effect=selective_urlopen):
            code, res = self.request('/api/ai/optimize', 'POST', {
                'provider': 'gemini', 'project_id': 'lb0123456789', 'confidential': False,
                'site_summary': {'plot_area_m2': 8800},
                'brief': {'target_gfa': 24000},
                'candidates': [{'index': 0, 'typology': 'courtyard', 'achieved_gfa': 24000}]
            })
            self.assertEqual(code, 200)
            self.assertTrue(res['ok'])
            self.assertEqual(res['decision']['recommended_typology'], 'courtyard')

            # Verify /api/ai/redraw, /api/ai/render, and /api/ai/copilot
            fake_redraw = {
                'concept_name': 'Stepped Campus',
                'architectural_summary': 'Podium + 2 towers',
                'buildings': [{'name': 'Tower 1', 'use': 'res', 'floors': 12, 'ftf': 3.2, 'glazing': 0.5, 'outer': [[4, 4], [30, 4], [30, 24], [4, 24]]}],
                'greens': [[[35, 10], [60, 10], [60, 35], [35, 35]]],
                'unit_mix': {'studio': 20, '1br': 35, '2br': 30, '3br': 15}
            }
            gemini_resp['candidates'][0]['content']['parts'][0]['text'] = json.dumps(fake_redraw)
            code2, res2 = self.request('/api/ai/redraw', 'POST', {
                'provider': 'gemini', 'project_id': 'lb0123456789', 'confidential': False,
                'plot': [[0, 0], [110, 0], [110, 80], [0, 80]],
                'prompt': 'Stepped Campus'
            })
            self.assertEqual(code2, 200)
            self.assertEqual(res2['redraw']['concept_name'], 'Stepped Campus')

            gemini_resp['candidates'][0]['content']['parts'][0]['text'] = json.dumps({'title': 'Sunset Render'})
            code3, res3 = self.request('/api/ai/render', 'POST', {
                'provider': 'gemini', 'project_id': 'lb0123456789', 'confidential': False,
                'style': 'golden_hour',
                'prompt': 'Sunset render'
            })
            self.assertEqual(code3, 200)
            self.assertTrue(res3['ok'])

            gemini_resp['candidates'][0]['content']['parts'][0]['text'] = json.dumps({'headline': 'Feasible'})
            code4, res4 = self.request('/api/ai/copilot', 'POST', {
                'provider': 'gemini', 'project_id': 'lb0123456789', 'confidential': False,
                'metrics': {'gfa_m2': 24000},
                'question': 'Audit efficiency'
            })
            self.assertEqual(code4, 200)
            self.assertTrue(res4['ok'])

    def test_local_status_endpoint(self):
        code, res = self.request('/api/ai/local_status')
        self.assertEqual(code, 200)
        self.assertTrue(res['ok'])
        self.assertIn('comfyui_online', res)

    def test_expo_generative_endpoint(self):
        code, res = self.request('/api/generative/expo', 'POST', {
            'plot': [[0, 0], [100, 0], [100, 70], [0, 70]],
            'target_gfa': 20000
        })
        self.assertEqual(code, 200)
        self.assertTrue(res['ok'])
        self.assertEqual(len(res['options']), 4)
        self.assertIn('podium_twin', [o['kind'] for o in res['options']])
        m0 = res['options'][0]['masses'][0]
        self.assertIn('structural_grid', m0)

    def test_comfyui_render_endpoint(self):
        fake_comfy = {
            'ok': True,
            'provider': 'comfyui',
            'model': 'FLUX 3 Image Klein (Local RTX 5080)',
            'rendered_image_b64': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            'filename': 'ExpoSketchRender_00001_.png',
            'art_direction': {'title': 'Test Render'}
        }
        with patch.object(server, '_render_comfyui', return_value=fake_comfy):
            code, res = self.request('/api/ai/render', 'POST', {
                'provider': 'comfyui',
                'prompt': 'A modern glass building',
                'style': 'photoreal_daylight'
            })
            self.assertEqual(code, 200)
            self.assertTrue(res['ok'])
            self.assertEqual(res['provider'], 'comfyui')
            self.assertEqual(res['model'], 'FLUX 3 Image Klein (Local RTX 5080)')

    def test_ai_chat_endpoint(self):
        env_sim = {'SPACIO_ENABLE_CLOUD_AI': '1'}
        # 1. Cloud enabled, but provider key not configured -> simulated advisory response
        with patch.dict(os.environ, env_sim, clear=True):
            code, res = self.request('/api/ai/chat', 'POST', {
                'provider': 'claude', 'project_id': 'lb0123456789', 'confidential': False,
                'message': 'Make Tower 1 18 storeys'
            })
            self.assertEqual(code, 200)
            self.assertTrue(res['ok'])
            self.assertTrue(res.get('simulated'))
            self.assertIn('API Key Not Configured on Server', res['reply'])

        # 2. With Claude API key in server environment -> live mock response
        fake_claude_resp = {
            'reply': 'Increased Tower 1 to 18 storeys with 3.4m floor heights.',
            'action_type': 'modify_building',
            'summary_badge': 'Updated to 18F',
            'modifications': [{'id_or_name': 'Tower 1', 'patch': {'floors': 18, 'use': 'office'}}],
            'new_buildings': []
        }
        orig_urlopen = urllib.request.urlopen
        def selective_chat(req, *args, **kwargs):
            url = req.full_url if hasattr(req, 'full_url') else str(req)
            if '127.0.0.1' in url:
                return orig_urlopen(req, *args, **kwargs)
            class FakeResp(io.BytesIO):
                def __enter__(self): return self
                def __exit__(self, *a): pass
            return FakeResp(json.dumps({
                'content': [{'type': 'text', 'text': json.dumps(fake_claude_resp)}]
            }).encode())

        env_live = {'SPACIO_ENABLE_CLOUD_AI': '1', 'ANTHROPIC_API_KEY': 'server-claude-key'}
        with patch.dict(os.environ, env_live, clear=True), patch('urllib.request.urlopen', side_effect=selective_chat):
            code2, res2 = self.request('/api/ai/chat', 'POST', {
                'provider': 'claude', 'project_id': 'lb0123456789', 'confidential': False,
                'message': 'Make Tower 1 18 storeys',
                'state': {'plot': [[0,0],[100,0],[100,70],[0,70]]}
            })
            self.assertEqual(code2, 200)
            self.assertTrue(res2['ok'])
            self.assertEqual(res2['action_type'], 'modify_building')
            self.assertEqual(res2['modifications'][0]['patch']['floors'], 18)

    def test_subprocess_timeout_termination(self):
        mock_proc = MagicMock()
        mock_proc.communicate.side_effect = [subprocess.TimeoutExpired(cmd='expo_bridge', timeout=25), ('', '')]
        with patch.object(server.subprocess, 'Popen', return_value=mock_proc):
            code, res = self.request('/api/generative/expo', 'POST', {'plot': [[0, 0], [10, 0], [10, 10], [0, 10]]})
            self.assertEqual(code, 504)
            self.assertIn('timed out and was terminated', res['detail'])
            mock_proc.kill.assert_called_once()

    def test_backup_rotation_125_saves(self):
        # Create a project and perform 125 saves across revision digit boundaries
        code, doc = self.request('/api/projects', 'POST', {'project': {'name': 'Rotation Project'}})
        self.assertEqual(code, 201)
        pid = doc['id']
        route = f'/api/projects/{pid}'

        for ver in range(1, 125):
            code_upd, res_upd = self.request(route, 'PUT', {
                'base_version': ver,
                'project': {'name': f'Version {ver + 1}'}
            })
            self.assertEqual(code_upd, 200)
            self.assertEqual(res_upd['version'], ver + 1)

        p_hist = os.path.join(self.hist_dir, pid)
        snaps = os.listdir(p_hist)
        self.assertEqual(len(snaps), 20, f'Expected 20 snapshots retained, got {len(snaps)}')
        retained_vers = sorted([int(s.split('_v')[1].split('_')[0]) for s in snaps])
        expected_vers = list(range(106, 126))
        self.assertEqual(retained_vers, expected_vers, f'Expected newest 20 versions {expected_vers}, got {retained_vers}')

    def test_malformed_http_documents(self):
        code, doc = self.request('/api/projects', 'POST', {'project': {'name': 'Validation Project'}})
        self.assertEqual(code, 201)
        pid = doc['id']
        route = f'/api/projects/{pid}'

        # Test case 1: shapes as a string 'invalid'
        bad_doc1 = {'base_version': 1, 'project': {'alternatives': [{'masses': [{'shapes': 'invalid'}]}]}}
        code1, err1 = self.request(route, 'PUT', bad_doc1)
        self.assertEqual(code1, 400)
        self.assertIn('shapes must be a list', err1['detail'])

        # Test case 2: outer as null
        bad_doc2 = {'base_version': 1, 'project': {'alternatives': [{'masses': [{'shapes': [{'outer': None}]}]}]}}
        code2, err2 = self.request(route, 'PUT', bad_doc2)
        self.assertEqual(code2, 400)
        self.assertIn('shape[0].outer must be a list', err2['detail'])

        # Test case 3: fractional floors (2.5)
        bad_doc3 = {'base_version': 1, 'project': {'alternatives': [{'masses': [{'floors': 2.5}]}]}}
        code3, err3 = self.request(route, 'PUT', bad_doc3)
        self.assertEqual(code3, 400)
        self.assertIn('must be an integer', err3['detail'])

        # Test case 4: boolean as floors (True)
        bad_doc4 = {'base_version': 1, 'project': {'alternatives': [{'masses': [{'floors': True}]}]}}
        code4, err4 = self.request(route, 'PUT', bad_doc4)
        self.assertEqual(code4, 400)
        self.assertIn('must be an integer', err4['detail'])

        # Test case 5: malformed holes
        bad_doc5 = {'base_version': 1, 'project': {'alternatives': [{'masses': [{'shapes': [{
            'outer': [[0, 0], [20, 0], [20, 20]],
            'holes': 'not-a-list'
        }]}]}]}}
        code5, err5 = self.request(route, 'PUT', bad_doc5)
        self.assertEqual(code5, 400)
        self.assertIn('holes must be a list', err5['detail'])

        # Ensure project on disk remains uncorrupted at version 1
        current = self.request(route)[1]
        self.assertEqual(current['version'], 1)
        self.assertEqual(current['project']['name'], 'Validation Project')

    def test_degraded_recovery_reporting(self):
        code, doc = self.request('/api/projects', 'POST', {'project': {'name': 'Degraded Project'}})
        self.assertEqual(code, 201)
        pid = doc['id']
        route = f'/api/projects/{pid}'

        # Mock snapshot creation to simulate an I/O failure (e.g. disk full or permissions)
        with patch('server.os.makedirs', side_effect=OSError('Disk quota exceeded')):
            code_upd, res_upd = self.request(route, 'PUT', {
                'base_version': 1,
                'project': {'name': 'Degraded Update'}
            })
            self.assertEqual(code_upd, 200)
            self.assertEqual(res_upd['version'], 2)
            self.assertTrue(res_upd.get('recovery_degraded'))
            self.assertIn('Disk quota exceeded', res_upd.get('warning', ''))

        # Verify the project document itself was preserved
        current = self.request(route)[1]
        self.assertEqual(current['version'], 2)
        self.assertEqual(current['project']['name'], 'Degraded Update')


class AdapterTests(unittest.TestCase):
    def test_disabled_by_default(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(ai_adapters.AdapterError):
                ai_adapters.advise('openai', 'test')

    def test_request_contracts_and_sanitized_failures(self):
        env = {'SPACIO_ENABLE_CLOUD_AI': '1', 'OPENAI_API_KEY': 'test-secret',
               'ANTHROPIC_API_KEY': 'test-secret', 'SPACIO_OPENAI_MODEL': 'configured-model',
               'SPACIO_CLAUDE_MODEL': 'configured-model'}
        for provider in ('openai', 'claude'):
            response = {'output': [{'content': [{'type': 'output_text', 'text': 'Advice'}]}]} if provider == 'openai' else {'content': [{'type': 'text', 'text': 'Advice'}]}
            with patch.dict(os.environ, env, clear=True), patch('urllib.request.build_opener') as factory:
                factory.return_value.open.return_value.__enter__.return_value = io.BytesIO(json.dumps(response).encode())
                result = ai_adapters.advise(provider, 'Concept context')
                self.assertEqual(result['text'], 'Advice')
                req = factory.return_value.open.call_args.args[0]
                self.assertTrue(req.full_url.startswith('https://api.'))
                self.assertNotIn('test-secret', req.data.decode())
                payload = json.loads(req.data)
                self.assertEqual(payload['model'], 'configured-model')
                if provider == 'openai':
                    self.assertFalse(payload['store'])
                factory.return_value.open.side_effect = RuntimeError('test-secret')
                with self.assertRaises(ai_adapters.AdapterError) as raised:
                    ai_adapters.advise(provider, 'Context')
                self.assertNotIn('test-secret', str(raised.exception))


if __name__ == '__main__':
    unittest.main()
