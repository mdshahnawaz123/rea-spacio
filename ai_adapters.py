"""Future cloud advice boundary. Never generates or executes geometry/code.

No HTTP route is exposed. A future authenticated, consent-based route can call advise.
Keys and model names are read only from server environment, never project JSON.
"""
import json
import os
import urllib.request


class AdapterError(Exception):
    pass


def status():
    cloud_enabled = os.environ.get("SPACIO_ENABLE_CLOUD_AI") == "1"
    providers = (
        ("openai", "OPENAI_API_KEY"),
        ("claude", "ANTHROPIC_API_KEY"),
        ("gemini", "GEMINI_API_KEY"),
        ("local", "SPACIO_LOCAL_AI_URL"),
    )
    res = {
        p: {
            "configured": bool(os.environ.get(k)),
            "enabled": (cloud_enabled or p == "local") and bool(os.environ.get(k)),
        }
        for p, k in providers
    }
    res["cloud_enabled"] = cloud_enabled
    return res


def advise(provider, prompt):
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 12000:
        raise AdapterError("Provide 1–12000 characters of advice context")

    system = "Provide architectural concept advice only. Do not claim authority approval. Geometry and quantities are calculated separately by deterministic software."

    if provider == "local":
        local_url = os.environ.get("SPACIO_LOCAL_AI_URL", "http://localhost:11434/v1/chat/completions")
        local_model = os.environ.get("SPACIO_LOCAL_AI_MODEL", "qwen2.5-coder")
        body = {
            "model": local_model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            "max_tokens": 1500,
            "temperature": 0.2,
        }
        try:
            req = urllib.request.Request(local_url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode())
                text = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                return {"provider": "local", "model": local_model, "text": text, "advisory_only": True}
        except Exception as e:
            raise AdapterError(f"Local AI request failed: {e}") from None

    if os.environ.get("SPACIO_ENABLE_CLOUD_AI") != "1":
        raise AdapterError("Cloud advice is disabled")
    if provider not in ("openai", "claude"):
        raise AdapterError("Unsupported provider")
    key = os.environ.get("OPENAI_API_KEY" if provider == "openai" else "ANTHROPIC_API_KEY")
    model = os.environ.get("SPACIO_OPENAI_MODEL" if provider == "openai" else "SPACIO_CLAUDE_MODEL")
    if not key or not model:
        raise AdapterError("Server key and model configuration are required")
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + key}
    if provider == "openai":
        url = "https://api.openai.com/v1/responses"
        body = {"model": model, "instructions": system, "input": prompt, "max_output_tokens": 1500, "store": False}
    else:
        url = "https://api.anthropic.com/v1/messages"
        headers["anthropic-version"] = "2023-06-01"
        body = {"model": model, "system": system, "messages": [{"role": "user", "content": prompt}], "max_tokens": 1500}
    # Fixed HTTPS hosts, no redirects, no caller-supplied endpoints or headers.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    try:
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers)
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=30) as response:
            raw = response.read(1024 * 1024 + 1)
            if len(raw) > 1024 * 1024:
                raise ValueError("Response too large")
            result = json.loads(raw)
        if provider == "claude":
            text = "\n".join(x["text"] for x in result.get("content", []) if x.get("type") == "text")
        else:
            text = "\n".join(c["text"] for x in result.get("output", []) for c in x.get("content", []) if c.get("type") == "output_text")
        return {"provider": provider, "text": text, "advisory_only": True}
    except Exception:
        # Provider errors can contain credentials or submitted project context.
        raise AdapterError("Cloud provider request failed") from None
