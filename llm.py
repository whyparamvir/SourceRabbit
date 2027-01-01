"""Mistral access for SourceRabbit. Server side only. Keys never leave this module."""
import ctypes, http.client, json, os, threading, time

HOST = "api.mistral.ai"


def _vault(name):
    from ctypes import wintypes as w

    class Credential(ctypes.Structure):
        _fields_ = [("Flags", w.DWORD), ("Type", w.DWORD), ("TargetName", w.LPWSTR), ("Comment", w.LPWSTR),
                    ("LastWritten", w.FILETIME), ("CredentialBlobSize", w.DWORD), ("CredentialBlob", ctypes.c_void_p),
                    ("Persist", w.DWORD), ("AttributeCount", w.DWORD), ("Attributes", ctypes.c_void_p),
                    ("TargetAlias", w.LPWSTR), ("UserName", w.LPWSTR)]

    api = ctypes.WinDLL("Advapi32.dll")
    ptr = ctypes.POINTER(Credential)()
    if not api.CredReadW(ctypes.c_wchar_p("HackOrbit/SourceRabbit/" + name), 1, 0, ctypes.byref(ptr)):
        return ""
    try:
        raw = ctypes.string_at(ptr.contents.CredentialBlob, ptr.contents.CredentialBlobSize)
        return raw.decode("utf-16-le" if b"\0" in raw else "utf-8").rstrip("\0")
    finally:
        api.CredFree(ptr)


def key(name="MISTRAL_API_KEY"):
    try:
        value = os.getenv(name) or (_vault(name) if os.name == "nt" else "")
        return value if value.isascii() and value.isprintable() and " " not in value else ""
    except (OSError, UnicodeError):
        return ""


class LLMError(Exception):
    """Carries a fixed category only, never provider content."""


def request(method, path, body=None, timeout=90):
    conn = http.client.HTTPSConnection(HOST, timeout=timeout)
    try:
        conn.request(method, path, json.dumps(body) if body else None,
                     {"Authorization": "Bearer " + key(), "Content-Type": "application/json"})
        r = conn.getresponse()
        return r.status, r.read(), dict(r.getheaders())
    finally:
        conn.close()


# Requests and tokens per minute, kept under the observed account limits.
LIMITS = {"mistral-small-2603": (800, 430000), "zai-glm-5-4": (600, 4000000), "mistral-large-2512": (20, 90000),
          "mistral-medium-3.5": (40, 90000), "deepseek-v4-1-flash-1017": (100, 700000), "ministral-8b-2512": (50, 85000),
          "mistral-large-4": (16, 160000)}
_lock = threading.Lock()
_sent = {}
USAGE = {}


def _pace(model, tokens):
    rpm, tpm = LIMITS.get(model, (15, 60000))
    while True:
        with _lock:
            now = time.monotonic()
            log = [x for x in _sent.get(model, []) if x[0] > now - 60]
            recent = [x for x in log if x[0] > now - 1]
            if len(log) < rpm and sum(x[1] for x in log) + tokens <= max(tpm, tokens) and len(recent) < max(1, rpm / 40):
                _sent[model] = log + [(now, tokens)]
                return
        time.sleep(0.2)


def _save(path, content, usage):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(f".{os.getpid()}.{threading.get_ident()}.tmp")
    part.write_text(json.dumps({"text": content or "", "usage": usage}), encoding="utf-8")
    try:
        os.replace(part, path)
    except PermissionError:  # another worker is reading the same entry
        part.unlink(missing_ok=True)


_cli = threading.Semaphore(8)


def _claude_code(model, system, prompt):
    import shutil, subprocess, tempfile
    import hashlib
    from pathlib import Path
    system = system or "Answer the request."  # a file, because claude.cmd cuts arguments at a line break
    instructions = Path(tempfile.gettempdir()) / f"sr-{hashlib.sha256(system.encode()).hexdigest()[:12]}.txt"
    if not instructions.exists():
        instructions.write_text(system, encoding="utf-8")
    with _cli:
        try:
            run = subprocess.run([shutil.which("claude"), "-p", "--model", model, "--system-prompt-file", str(instructions), "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence", "--disable-slash-commands", "--output-format", "json"],
                                 input=prompt, capture_output=True, text=True, encoding="utf-8", timeout=180, cwd=tempfile.gettempdir())
            d = json.loads(run.stdout)
        except (subprocess.TimeoutExpired, ValueError, OSError):
            raise LLMError("command line failed") from None
    if d.get("is_error") or not isinstance(d.get("result"), str):
        raise LLMError("plan limit or refusal")
    with _lock:
        t = USAGE.setdefault("claude-code/" + model, [0, 0, 0]); t[0] += 1; t[1] += round(1e6 * d.get("total_cost_usd", 0)); t[2] += d["usage"]["output_tokens"]
    return d["result"], {"in": d["usage"]["input_tokens"], "out": d["usage"]["output_tokens"], "stop": d.get("stop_reason")}


def chat(model, prompt, system=None, max_tokens=1500, as_json=False, temperature=0.0, seed=0, cache=None, effort=None, expect=800):
    """Return (text, usage). Cached by content when a directory is given. No provider fallback."""
    import hashlib
    from pathlib import Path
    if hasattr(model, "provider"):  # the visitor's own key: nothing is cached or counted
        import own
        return own.chat(model, prompt, system, max_tokens, as_json)
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": temperature, "random_seed": seed}
    if as_json:
        body["response_format"] = {"type": "json_object"}
    if effort:
        body["reasoning_effort"] = effort
    path = None
    if cache:
        name = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
        path = Path(cache) / name[:2] / (name + ".json")
        if path.exists():
            try:
                hit = json.loads(path.read_text(encoding="utf-8"))
                return hit["text"], hit["usage"]
            except ValueError:  # interrupted write
                pass
    if os.getenv("LLM_OFFLINE"):  # replay saved answers only
        raise LLMError("offline")
    if model.startswith("claude-code/"):  # local testing on the developer's own Claude plan, never for a public site
        content, usage = _claude_code(model.split("/", 1)[1], system, prompt)
        if path:
            _save(path, content, usage)
        return content, usage
    for attempt in range(3):
        _pace(model, len(system or "") // 4 + len(prompt) // 4 + min(max_tokens, expect))
        try:
            status, raw, _ = request("POST", "/v1/chat/completions", body, timeout=240)
        except (OSError, http.client.HTTPException):
            status, raw = 599, b""
        if status == 200:
            break
        if status == 429 or status < 500:
            raise LLMError("quota or rate limit" if status == 429 else "authentication" if status in (401, 403) else f"rejected {status}")
        time.sleep(2 + 4 * attempt)
    else:
        raise LLMError("provider unavailable")
    data = json.loads(raw)
    choice = data["choices"][0]
    content = choice["message"]["content"]
    if isinstance(content, list):
        content = "".join(part.get("text", "") for part in content if part.get("type") == "text")
    usage = {"in": data["usage"]["prompt_tokens"], "out": data["usage"]["completion_tokens"], "stop": choice.get("finish_reason")}
    with _lock:
        total = USAGE.setdefault(model, [0, 0, 0])
        total[0] += 1; total[1] += usage["in"]; total[2] += usage["out"]
    if path:
        _save(path, content, usage)
    return content or "", usage


def loads(text):
    text = text.strip()
    if "```" in text:
        text = text.split("```")[1].removeprefix("json")
    return json.loads(text[text.index("{"):text.rindex("}") + 1])
