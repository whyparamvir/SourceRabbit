"""A visitor's own AI key. Used in memory for one request, then forgotten. Never saved, logged, cached or echoed."""
import http.client, json, re, threading, time

import llm

# The only places a visitor's key can ever be sent. Visitors cannot supply an address.
PROVIDERS = {
    "openai": dict(name="OpenAI", host="api.openai.com", base="/v1", prefer=[r"^gpt-[\d.]+-mini$", r"^gpt-[\d.]+$", r"^gpt"]),
    "anthropic": dict(name="Claude", host="api.anthropic.com", base="/v1", prefer=[r"haiku", r"sonnet"]),
    "gemini": dict(name="Gemini", host="generativelanguage.googleapis.com", base="/v1beta/openai", prefer=[r"flash(?!.*(lite|preview|exp))", r"flash"]),
    "mistral": dict(name="Mistral", host="api.mistral.ai", base="/v1", prefer=[r"^mistral-small-latest$", r"^mistral-small"]),
    "groq": dict(name="Groq", host="api.groq.com", base="/openai/v1", prefer=[r"gpt-oss-120b", r"70b", r"gpt-oss"]),
    "openrouter": dict(name="OpenRouter", host="openrouter.ai", base="/api/v1", prefer=[r"^anthropic/claude-haiku-[\d.]+$", r"^openai/gpt-[\d.]+-mini$", r"^mistralai/mistral-small"]),
}
NOT_CHAT = re.compile(r"embed|tts|whisper|image|audio|moderat|realtime|transcri|dall-e|sora|guard|ocr|veo|imagen|lyria|speech|search|computer-use|babbage|davinci|:batch|live|robotics|rerank", re.I)
_busy = threading.BoundedSemaphore(24)


class Model(str):
    """A model name that carries its owner's key. Printing it shows the name only."""
    def __new__(cls, name, provider, key):
        self = super().__new__(cls, name)
        self.provider, self._key, self._turns = provider, key, threading.Semaphore(3)
        return self

    def __reduce__(self):  # never written out, even by accident
        raise TypeError("not serialisable")


class Refused(llm.LLMError):
    """kind: key, credit, model or down. The provider's own words are never passed on."""
    def __init__(self, kind):
        super().__init__(kind); self.kind = kind


def read(headers):
    """The visitor's provider, key and model from request headers, or None. Raises ValueError if malformed."""
    key, provider, model = (headers.get(h, "") for h in ("x-ai-key", "x-ai-provider", "x-ai-model"))
    if not key and not provider:
        return None
    if provider not in PROVIDERS or not re.fullmatch(r"[\x21-\x7e]{16,400}", key) or not re.fullmatch(r"[\w.:/@+-]{0,120}", model, re.A):
        raise ValueError("malformed")
    return Model(model, provider, key)


def _send(provider, key, method, path, body=None, timeout=90):
    p = PROVIDERS[provider]
    auth = {"x-api-key": key, "anthropic-version": "2023-06-01"} if provider == "anthropic" else {"Authorization": "Bearer " + key}
    conn = http.client.HTTPSConnection(p["host"], timeout=timeout)  # no redirects, so the key cannot be forwarded
    try:
        conn.request(method, p["base"] + path, json.dumps(body) if body else None, {**auth, "Content-Type": "application/json", "User-Agent": "SourceRabbit/1.0"})
        r = conn.getresponse()
        return r.status, r.read(6_000_000), r.getheader("Retry-After") or ""
    except (OSError, http.client.HTTPException):
        return 599, b"", ""
    finally:
        conn.close()


def _refuse(status):
    raise Refused("key" if status in (401, 403) else "credit" if status in (402, 429) else "down" if status >= 500 else "model")


def models(m):
    """Check the key with a free call and list the models it can use, best default first."""
    if m.provider == "openrouter":  # its model list is public, so test the key separately
        status, _, _ = _send("openrouter", m._key, "GET", "/key", timeout=20)
        if status != 200:
            _refuse(status)
    status, raw, _ = _send(m.provider, m._key, "GET", "/models" + ("?limit=100" if m.provider == "anthropic" else ""), timeout=20)
    if status != 200:
        _refuse(401 if status == 400 else status)  # Gemini answers 400 to a bad key
    try:
        found = [str(x["id"]).removeprefix("models/") for x in json.loads(raw)["data"]]
    except (ValueError, KeyError, TypeError):
        raise Refused("down") from None
    found = sorted({x for x in found if not NOT_CHAT.search(x) and re.fullmatch(r"[\w.:/@+-]{1,120}", x, re.A)})
    newest = lambda x: [int(n) for n in re.findall(r"\d+", x)[:3]]
    best = next((max(hits, key=newest) for want in PROVIDERS[m.provider]["prefer"] if (hits := [x for x in found if re.search(want, x)])), found[0] if found else "")
    if not best:
        raise Refused("model")
    return dict(provider=m.provider, name=PROVIDERS[m.provider]["name"], model=best, models=found[:600])


def chat(m, prompt, system, max_tokens, as_json):
    room = max(max_tokens * 3, 6000)  # some models think before they answer
    if m.provider == "anthropic":
        path, body = "/messages", {"model": str(m), "max_tokens": room, "messages": [{"role": "user", "content": prompt}], **({"system": system} if system else {})}
    else:
        path = "/chat/completions"
        body = {"model": str(m), "messages": ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}],
                ("max_completion_tokens" if m.provider in ("openai", "groq") else "max_tokens"): room, **({"response_format": {"type": "json_object"}} if as_json else {})}
    with m._turns, _busy:
        for attempt in range(3):
            status, raw, wait = _send(m.provider, m._key, "POST", path, body)
            if status == 200:
                break
            if status == 400 and "response_format" in body:  # not every model has a JSON mode
                body.pop("response_format"); continue
            if status == 429 and attempt < 2 and wait.isdigit() and int(wait) <= 15:  # the provider says when to come back
                time.sleep(int(wait) + .5); continue
            if status >= 500 and attempt == 0:
                time.sleep(1.5); continue
            _refuse(status)
        else:
            _refuse(status)
    try:
        d = json.loads(raw)
        if m.provider == "anthropic":
            return "".join(x.get("text", "") for x in d["content"] if x.get("type") == "text"), {}
        text = d["choices"][0]["message"].get("content") or ""
        return text if isinstance(text, str) else "".join(x.get("text", "") for x in text), {}
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise Refused("model") from None


def exchange(code, verifier):
    """Finish 'Sign in with OpenRouter'. Returns a key the visitor controls and can revoke there."""
    conn = http.client.HTTPSConnection("openrouter.ai", timeout=20)
    try:
        conn.request("POST", "/api/v1/auth/keys", json.dumps(dict(code=code, code_verifier=verifier, code_challenge_method="S256")), {"Content-Type": "application/json"})
        r = conn.getresponse(); raw = r.read(20000)
        if r.status != 200:
            _refuse(401 if r.status < 500 else 503)
        return str(json.loads(raw)["key"])
    except (OSError, http.client.HTTPException, ValueError, KeyError):
        raise Refused("down") from None
    finally:
        conn.close()
