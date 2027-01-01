"""Offline contract checks. Both the credential sources and TLS transport are fakes."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import server


TEXT = "East used at least 37.5% less water per metre."
CLAIM = dict(scope="east", metric="intensity", op="gte", direction="down",
             percent=37.5, valid=True, span="at least 37.5% less water per metre")
DUMMY = "synthetic-only"


class ServerTests(unittest.TestCase):
    def setUp(self):
        def replace(name):
            mock = patch(name)
            self.addCleanup(mock.stop)
            return mock.start()

        self.os = replace("server.os")
        self.os.getenv.side_effect = lambda name, default=None: {
            "FABLEAI_API_KEY": DUMMY, "FABLEAI_MODEL": "test-model",
        }.get(name, default)
        self.windows = replace("server._windows_key")
        self.tls = replace("server.http.client.HTTPSConnection")
        self.conn = self.tls.return_value
        self.response = self.conn.getresponse.return_value
        self.response.status = 200
        self.reply(CLAIM)
        server._calls.clear()
        self.addCleanup(server._calls.clear)
        self.client = TestClient(server.app)
        self.addCleanup(self.client.close)

    def reply(self, result):
        self.response.read.return_value = json.dumps({
            "choices": [{"message": {"content": json.dumps(result)}}],
        }).encode()

    def post(self, **changes):
        return self.client.post("/api/interpret", json={"text": TEXT, "consent": True, **changes})

    def test_only_public_assets(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(server, "ROOT", Path(folder)):
            for name in ("index.html", "style.css", "engine.js", "app.js", "evidence.js"):
                (Path(folder) / name).write_text(name)
                response = self.client.get("/case" if name == "index.html" else "/" + name)
                self.assertEqual(response.text, name)
            for path in ("/server.py", "/.env", "/docs", "/openapi.json", "/dir/app.js"):
                self.assertEqual(self.client.get(path).status_code, 404)
        self.os.getenv.assert_not_called()
        self.tls.assert_not_called()

    def test_status_and_missing_setup(self):
        self.assertEqual(self.client.get("/api/status").json(), {"available": True})
        self.windows.assert_not_called()
        self.os.getenv.side_effect = None
        self.os.getenv.return_value = ""
        self.os.name = "nt"
        self.windows.return_value = DUMMY
        self.assertEqual(self.client.get("/api/status").json(), {"available": True})
        self.windows.return_value = ""
        self.assertEqual(self.client.get("/api/status").json(), {"available": False})
        self.assertEqual(self.post().status_code, 503)
        self.tls.assert_not_called()

    def test_reject_before_credentials_or_network(self):
        for text in ("", " ", "z" * 401, "a@example.invalid", "https://example.invalid",
                     "phone +1 555 0100", "API_key=marker", "Bearer marker", "sk-fake",
                     "a＠example.invalid", "hidden\u200btext", "water\nuse"):
            response = self.post(text=text)
            self.assertEqual(response.status_code, 400)
            self.assertNotIn("marker", response.text)
        for data in ({"consent": False}, {"consent": 1}, {"consent": "true"},
                     {"text": 1}, {"source": "marker"}):
            self.assertEqual(self.post(**data).status_code, 400)
        for raw in ('{"text":"marker"}', "not json", "[]",
                    '{"text":"marker","consent":false,"consent":true}'):
            self.assertEqual(self.client.post("/api/interpret", content=raw,
                             headers={"Content-Type": "application/json"}).status_code, 400)
        self.assertEqual(self.post(text="x" * 5000).status_code, 413)
        self.assertEqual(self.client.post("/api/interpret", content=TEXT).status_code, 415)
        self.os.getenv.assert_not_called()
        self.windows.assert_not_called()
        self.tls.assert_not_called()

    def test_exact_contract_and_single_destination(self):
        result = self.post()
        self.assertEqual(result.json(), CLAIM)
        self.assertEqual(result.headers["cache-control"], "no-store")
        self.tls.assert_called_once_with("api.fableaiapi.com", timeout=12)
        method, path, body, headers = self.conn.request.call_args.args
        self.assertEqual((method, path), ("POST", "/v1/chat/completions"))
        self.assertEqual(headers["Authorization"], "Bearer " + DUMMY)
        self.assertNotIn(DUMMY, body + result.text)
        payload = json.loads(body)
        self.assertEqual(payload["model"], "test-model")
        self.assertEqual(payload["messages"][1:], [{"role": "user", "content": TEXT}])
        self.conn.close.assert_called_once()
        other = "Both sites individually used more water."
        self.reply(dict(scope="each", metric="total", op="direction", direction="up",
                        percent=None, valid=True))
        self.assertIsNone(self.post(text=other).json()["percent"])
        self.assertNotIn(TEXT, self.conn.request.call_args.args[2])
        self.reply({"valid": False})
        self.assertFalse(self.post(text="Today is Tuesday").json()["valid"])

    def test_bad_output(self):
        for changes in (dict(percent=22), dict(percent=True), dict(percent="37.5"),
                        dict(percent=None), dict(op="direction"), dict(scope="any"),
                        dict(metric="total litres"), dict(direction="unknown"), dict(valid=1),
                        dict(span="invented"), dict(span="East"), dict(extra="marker")):
            server._calls.clear()
            self.reply({**CLAIM, **changes})
            self.assertEqual(self.post().status_code, 502)

    def test_provider_errors_are_private_and_never_retried(self):
        self.response.status = 307
        self.assertEqual(self.post().status_code, 502)
        self.response.status = 200
        self.response.read.return_value = b"invalid"
        self.assertEqual(self.post().status_code, 502)
        self.conn.request.side_effect = TimeoutError(TEXT + DUMMY)
        result = self.post()
        self.assertEqual(result.status_code, 502)
        self.assertNotIn(TEXT, result.text)
        self.assertNotIn(DUMMY, result.text)
        self.assertEqual(self.conn.request.call_count, 3)
        self.assertEqual(self.conn.close.call_count, 3)

    def test_provider_diagnostics_are_redacted(self):
        for code, category in [(401, "authentication"), (402, "billing"), (429, "quota")]:
            self.response.status = code
            res = self.post()
            self.assertEqual(res.status_code, 502)
            self.assertIn(category, res.text)
            self.assertNotIn(DUMMY, res.text)
        self.response.read.assert_not_called()

    def test_overload_redacted_on_both_routes(self):
        self.response.status = 503
        for route in ("interpret", "extract"):
            for body, message in [(b'overloaded_error capacity synthetic-only', 'FableAI model at capacity'),
                                  (b'upstream synthetic-only', 'FableAI temporarily unavailable')]:
                self.response.read.return_value = body
                result = self.client.post('/api/'+route, json={"text":TEXT, "consent":True})
                self.assertEqual(result.status_code, 503)
                self.assertEqual(result.json(), {"detail": message})
        self.assertEqual(self.conn.request.call_count, 4)

    def test_rate_limit(self):
        for _ in range(12):
            self.assertEqual(self.post().status_code, 200)
        self.assertEqual(self.post().status_code, 429)
        self.assertEqual(self.conn.request.call_count, 12)

    def test_extract_requires_actual_record_spans(self):
        body = {"text": "East Mill. Two 30-day periods. P1 5,000 L and P2 6,000 L.", "consent": True}
        reading = dict(scope="east", unit="L", first=5000, second=6000,
                       first_span="P1 5,000 L", second_span="P2 6,000 L")
        for change in ({"consent": False}, {"text": "CANARY@example.invalid"}):
            res = self.client.post("/api/extract", json={**body, **change})
            self.assertEqual(res.status_code, 400)
            self.assertNotIn("CANARY", res.text)
        self.tls.assert_not_called()
        self.reply(reading)
        self.assertEqual(self.client.post("/api/extract", json=body).json(), reading)
        for bad in ({"first": 500}, {"second_span": "Fake"}, {"unit": "m"}, {"scope": "west"}):
            self.reply({**reading, **bad})
            self.assertEqual(self.client.post("/api/extract", json=body).status_code, 502)

    def test_global_budgets_expire(self):
        with patch("server.time") as clock:
            for minute in range(10):
                clock.monotonic.return_value = minute * 60
                for visitor in range(20):
                    server._reserve(visitor)
                self.assertEqual(self.post().status_code, 429)
            clock.monotonic.return_value = 600
            self.assertEqual(self.post().status_code, 429)
            self.tls.assert_not_called()
            clock.monotonic.return_value = 86400
            self.assertEqual(self.post().status_code, 200)


if __name__ == "__main__":
    unittest.main()
