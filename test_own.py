"""The visitor's own AI key: where it goes, and every place it must not. Dummy values only, no network."""
import contextlib, io, json, logging, pickle, tempfile, unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import llm, own, server

KEY = "dummy-MARKER-not-a-real-key-0001"
HEAD = {"X-AI-Key": KEY, "X-AI-Provider": "openai", "X-AI-Model": "gpt-test-mini"}
DOC = [dict(id="D1", title="Log", text="Harbour mill used 400 litres in period 1 and 300 litres in period 2.")]


class Connection:
    """Stands in for the provider and records every request."""
    seen, answers = [], []

    def __init__(self, host, timeout=None):
        self.host = host

    def request(self, method, path, body=None, headers=None):
        Connection.seen.append(dict(host=self.host, method=method, path=path, body=json.loads(body) if body else None, headers=headers))

    def getresponse(self):
        status, body, wait = Connection.answers.pop(0) if len(Connection.answers) > 1 else Connection.answers[0]
        return mock.Mock(status=status, read=lambda *a: body if isinstance(body, bytes) else json.dumps(body).encode(), getheader=lambda *a: wait)

    def close(self):
        pass


def chat_reply(text):
    return 200, {"choices": [{"message": {"content": text}}]}, ""


class OwnKey(unittest.TestCase):
    def setUp(self):
        Connection.seen, Connection.answers = [], [chat_reply("{}")]
        server._own_calls.clear(); server._calls.clear(); server._lookups.clear()
        p = mock.patch.object(own.http.client, "HTTPSConnection", Connection); p.start(); self.addCleanup(p.stop)
        self.client = TestClient(server.app, base_url="https://example.test")

    def check(self, headers=HEAD, client=None):
        return (client or self.client).post("/api/investigate", json=dict(headline="Harbour mill used 25% less water", docs=DOC, consent=True), headers=headers)

    def test_key_goes_only_to_the_chosen_company(self):
        hosts = dict(openai="api.openai.com", anthropic="api.anthropic.com", gemini="generativelanguage.googleapis.com", mistral="api.mistral.ai", groq="api.groq.com", openrouter="openrouter.ai")
        self.assertEqual(hosts, {k: v["host"] for k, v in own.PROVIDERS.items()})
        for provider, host in hosts.items():
            Connection.seen = []; Connection.answers = [(200, {"content": [{"type": "text", "text": "hi"}]}, "") if provider == "anthropic" else chat_reply("hi")]
            self.assertEqual(llm.chat(own.Model("m-1", provider, KEY), "hello", "be brief", as_json=True)[0], "hi")
            self.assertEqual({x["host"] for x in Connection.seen}, {host})
            self.assertNotIn(KEY, json.dumps(Connection.seen[0]["body"])); self.assertNotIn(KEY, Connection.seen[0]["path"])
            self.assertIn(KEY, Connection.seen[0]["headers"].get("Authorization", "") + Connection.seen[0]["headers"].get("x-api-key", ""))

    def test_bad_headers_never_reach_a_provider(self):
        for bad in ({"X-AI-Provider": "http://evil.test"}, {"X-AI-Provider": "constructor"}, {"X-AI-Key": "short"}, {"X-AI-Key": KEY + " x"}, {"X-AI-Model": "a b"}, {"X-AI-Model": "m" * 200}):
            self.assertEqual(self.check({**HEAD, **bad}).status_code, 400, bad)
        self.assertEqual(Connection.seen, [])

    def test_refused_without_encryption(self):
        r = self.check(client=TestClient(server.app, base_url="http://example.test"))
        self.assertEqual(r.status_code, 400); self.assertIn("secure", r.text); self.assertEqual(Connection.seen, [])

    def test_never_echoed_logged_or_written(self):
        logs, out = io.StringIO(), io.StringIO(); handler = logging.StreamHandler(logs); logging.getLogger().addHandler(handler)
        self.addCleanup(logging.getLogger().removeHandler, handler)
        root = Path(server.ROOT); stamp = lambda: {p: p.stat().st_mtime_ns for d in (root, Path(tempfile.gettempdir())) for p in d.glob("sr-*")} | {p: p.stat().st_mtime_ns for p in root.glob("demo-cache/*/*")}
        before = stamp()
        for answer in ((401, {"error": "bad " + KEY}, ""), (402, {"error": KEY}, ""), (429, {"error": KEY}, ""), (404, {"error": KEY}, ""), (500, {"error": KEY}, ""), (200, b"broken " + KEY.encode(), ""), chat_reply("not json " + KEY)):
            Connection.answers = [answer]; server._own_calls.clear()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out), mock.patch("time.sleep"):
                r = self.check(); m = self.client.post("/api/ai/models", json={}, headers=HEAD)
            for shown in (r.text, m.text, str(r.headers), str(m.headers), logs.getvalue(), out.getvalue()):
                self.assertNotIn("MARKER", shown)
        self.assertEqual(before, stamp()); self.assertNotIn("MARKER", json.dumps(llm.USAGE))

    def test_clear_reasons(self):
        for status, want, words in ((401, 401, "refused"), (402, 402, "credit"), (429, 402, "credit"), (404, 422, "another model"), (503, 503, "not answering")):
            Connection.answers = [(status, {}, "")]
            with mock.patch("time.sleep"):
                r = self.check()
            self.assertEqual(r.status_code, want); self.assertIn(words, r.json()["detail"])

    def test_model_object_hides_the_key(self):
        m = own.Model("gpt-test", "openai", KEY)
        self.assertNotIn("MARKER", repr(m) + str(m) + json.dumps({"m": m}))
        with self.assertRaises(TypeError):
            pickle.dumps(m)

    def test_models_lists_chat_models_and_picks_one(self):
        Connection.answers = [(200, {"data": [{"id": x} for x in ("gpt-4-mini", "gpt-9.1-mini", "text-embedding-3", "gpt-image-2", "gpt-9.1", "<script>")]}, "")]
        d = self.client.post("/api/ai/models", json={}, headers=HEAD).json()
        self.assertEqual(d["model"], "gpt-9.1-mini"); self.assertEqual(d["models"], ["gpt-4-mini", "gpt-9.1", "gpt-9.1-mini"])

    def test_shared_allowance_is_untouched_and_guessing_is_slowed(self):
        Connection.answers = [(401, {}, "")]
        codes = [self.check().status_code for _ in range(14)]
        self.assertEqual(codes[:12], [401] * 12); self.assertEqual(codes[12:], [429] * 2); self.assertEqual(len(server._calls), 0)

    def test_saved_examples_do_not_spend_the_visitors_key(self):
        from cases import SAMPLES
        s = SAMPLES["riverloom"]; docs = [{k: d[k] for k in ("id", "title", "text")} for d in s["docs"]]
        r = self.client.post("/api/investigate", json=dict(headline=s["headline"], docs=docs, consent=True), headers=HEAD)
        self.assertEqual(r.json()["status"], "contradicted"); self.assertEqual(Connection.seen, [])

    def test_sign_in_exchange(self):
        Connection.answers = [(200, {"key": "dummy-exchanged-key-000"}, "")]
        good = dict(code="abcd1234", verifier="v" * 64)
        self.assertEqual(self.client.post("/api/ai/openrouter", json=good).json()["key"], "dummy-exchanged-key-000")
        self.assertEqual(Connection.seen[0]["host"], "openrouter.ai")
        for bad in (dict(code="a b", verifier="v" * 64), dict(code="abcd1234", verifier="short"), {}, [1]):
            self.assertEqual(self.client.post("/api/ai/openrouter", json=bad).status_code, 400)

    def test_visitor_without_a_key_is_told_the_shared_credit_is_gone(self):
        with mock.patch.object(llm, "request", return_value=(402, b"{}", {})), mock.patch.object(server, "LIVE_MODEL", "mistral-small-2603"):
            r = self.check({})
        self.assertEqual(r.status_code, 503); self.assertIn("Use your own AI key", r.json()["detail"])


if __name__ == "__main__":
    unittest.main()
