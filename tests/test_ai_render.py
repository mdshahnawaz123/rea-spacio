"""T-056: Server tests for .env loader and Google Nano Banana /api/ai/render-image endpoints."""
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def test_dotenv_loader_reads_key_without_overriding_env():
    with tempfile.TemporaryDirectory() as td:
        env_file = os.path.join(td, ".env")
        with open(env_file, "w", encoding="utf-8") as f:
            f.write('# comment\nGEMINI_API_KEY="test_key_123"\nAI_RENDER_CREDITS=7\n')
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("GEMINI_API_KEY", None)
            loaded = server._load_dotenv_file(env_file)
            assert loaded["GEMINI_API_KEY"] == "test_key_123"
            assert loaded["AI_RENDER_CREDITS"] == "7"
            assert os.environ.get("GEMINI_API_KEY") == "test_key_123"
            os.environ.pop("GEMINI_API_KEY", None)
            os.environ.pop("AI_RENDER_CREDITS", None)


def test_call_google_nano_banana_unconfigured_returns_503():
    with mock.patch.object(server, "_ai_render_config", return_value={
        "configured": False, "api_key": "", "provider": "google-nano-banana",
        "model": "gemini-2.5-flash-image", "credit_cost": 5, "pro_credit_cost": 15,
    }):
        code, res = server._call_google_nano_banana("AAAA", "image/png", "dubai_golden", "", "strict", "hd")
        assert code == 503
        assert res["ok"] is False
        assert res["needs_config"] is True
        assert ".env" in res["error"]


def test_call_google_nano_banana_success_uses_header_key_and_parses_image():
    captured = {}

    class FakeResp:
        def __enter__(self):
            return self
        def __exit__(self, *a):
            return False
        def read(self):
            return json.dumps({
                "candidates": [{
                    "content": {
                        "parts": [
                            {"text": "Rendered."},
                            {"inlineData": {"mimeType": "image/png", "data": "RkFLRV9QTkc="}},
                        ]
                    }
                }]
            }).encode("utf-8")

    def fake_urlopen(req, timeout=90):
        captured["url"] = req.full_url
        captured["headers"] = dict(req.header_items())
        return FakeResp()

    with mock.patch.object(server, "_ai_render_config", return_value={
        "configured": True, "api_key": "SECRET_TEST_KEY", "provider": "google-nano-banana",
        "model": "gemini-2.5-flash-image", "credit_cost": 5, "pro_credit_cost": 15,
    }), mock.patch.object(server.urllib.request, "urlopen", side_effect=fake_urlopen):
        code, res = server._call_google_nano_banana("AAAA", "image/png", "dubai_golden", "add palms", "strict", "hd")
        assert code == 200
        assert res["ok"] is True
        assert res["image_base64"] == "RkFLRV9QTkc="
        assert "SECRET_TEST_KEY" not in captured["url"], "API key must NEVER be in URL query string"
        assert captured["headers"].get("X-goog-api-key") == "SECRET_TEST_KEY"
