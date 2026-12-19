"""Tests for mx.py against a tiny fake server (stdlib only): python3 -m unittest -v test_mx"""
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

import mx

STATE = {"paused": False, "calls": []}


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        STATE["calls"].append(("GET", self.path, self.headers.get("Authorization")))
        if self.path == "/v1/control":
            return self._send(200, {"paused": STATE["paused"]})
        if self.path.startswith("/v1/messages"):
            return self._send(200, {"messages": [{"id": "m1", "from": "owner", "text": "do X"}, {"id": "m2", "from": "agent:x", "text": "ok"}]})
        if self.path.startswith("/v1/approvals"):
            return self._send(200, {"approvals": [{"id": "a1", "status": "approved"}]})
        self._send(404, {"error": {"code": "not_found", "message": "nope"}})

    def do_POST(self):
        body = self._body()
        STATE["calls"].append(("POST", self.path, body))
        if STATE["paused"] and self.path != "/v1/events":
            return self._send(423, {"error": {"code": "paused", "message": "Emergency stop is on"}})
        self._send(201, {"ok": True, "echo": body})


class MxTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), Fake)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        os.environ["MX_SERVER_URL"] = f"http://127.0.0.1:{cls.srv.server_port}"
        os.environ["MX_AGENT_TOKEN"] = "mxa_test"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        STATE.update(paused=False, calls=[])

    def test_control_exit_codes(self):
        self.assertEqual(mx.main(["control"]), 0)
        STATE["paused"] = True
        self.assertEqual(mx.main(["control"]), 2)

    def test_bearer_token_sent(self):
        mx.main(["control"])
        self.assertEqual(STATE["calls"][0][2], "Bearer mxa_test")

    def test_request_builds_contract_body(self):
        self.assertEqual(mx.main(["request", "--title", "Open fix PR", "--action", "github.open_pr", "--why", "tests fail",
                                  "--expected", "PR opened", "--risks", "none", "--risk", "low", "--payload", '{"pr": 3}']), 0)
        body = STATE["calls"][-1][2]
        self.assertEqual(body["expectedResult"], "PR opened")
        self.assertTrue(body["reversible"]); self.assertEqual(body["payload"], {"pr": 3})

    def test_paused_blocks_actions_but_not_reports(self):
        STATE["paused"] = True
        self.assertEqual(mx.main(["report", "--title", "still reporting"]), 0)
        self.assertEqual(mx.main(["executed", "a1", "--ok", "--summary", "done"]), 2)

    def test_messages_ack_only_owner(self):
        self.assertEqual(mx.main(["messages", "--ack"]), 0)
        self.assertEqual(STATE["calls"][-1], ("POST", "/v1/messages/ack", {"ids": ["m1"]}))

    def test_not_configured(self):
        saved = os.environ.pop("MX_AGENT_TOKEN")
        try:
            self.assertEqual(mx.main(["control"]), 3)
        finally:
            os.environ["MX_AGENT_TOKEN"] = saved

    def test_rejects_plain_http_remote(self):
        with self.assertRaises(mx.NotConfigured):
            mx.Client("http://example.com", "mxa_x")


if __name__ == "__main__":
    unittest.main()
