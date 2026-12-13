"""Integration check with a local OTLP/HTTP capture endpoint, security headers & room metrics."""
import http.server
import json
import os
import queue
import subprocess
import threading
import time
import urllib.request
from urllib.error import HTTPError, URLError

signals = queue.Queue()


class Receiver(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        payload = self.rfile.read(int(self.headers["Content-Length"]))
        signals.put((self.path, json.loads(payload)))
        self.send_response(200)
        self.end_headers()


with http.server.HTTPServer(("127.0.0.1", 0), Receiver) as collector:
    threading.Thread(target=collector.serve_forever, daemon=True).start()
    env = dict(os.environ, PORT="18080", METRICS_PORT="19091", WEB_ROOT="dist",
               OTLP=f"http://127.0.0.1:{collector.server_port}")
    app = subprocess.Popen(["node", "deploy/obs/server.mjs"], env=env)
    try:
        for attempt in range(50):
            try:
                urllib.request.urlopen("http://127.0.0.1:18080/healthz").close()
                break
            except URLError:
                time.sleep(0.1)
        resp = urllib.request.urlopen("http://127.0.0.1:18080/app.js?score=secret")
        assert "default-src 'self'" in resp.headers.get("Content-Security-Policy", "")
        assert resp.headers.get("X-Frame-Options") == "DENY"
        resp.read()

        payload = dict(signals.get(timeout=5) for _ in range(2))
        assert "secret" not in json.dumps(payload) and "score" not in json.dumps(payload)
        span = payload["/v1/traces"]["resourceSpans"][0]["scopeSpans"][0]["spans"][0]
        log = payload["/v1/logs"]["resourceLogs"][0]["scopeLogs"][0]["logRecords"][0]
        assert span["traceId"] == log["traceId"] and span["spanId"] == log["spanId"]
        attrs = {a["key"]: a["value"] for a in span["attributes"]}
        assert attrs["http.route"]["stringValue"] == "/app.js"
        assert int(attrs["http.response.body.size"]["intValue"]) > 0

        url = "http://127.0.0.1:18080/room"
        def send_room(body, origin="same-origin"):
            req = urllib.request.Request(url, body, {"Content-Type": "application/json", "Sec-Fetch-Site": origin})
            return urllib.request.urlopen(req, timeout=2)

        body = b'{"action":"create","name":"Secret","avatar":0,"game":1}'
        created = json.load(send_room(body))
        assert "token" in created and len(created["code"]) == 6

        for data, site in [(body, "cross-site"), (body + b" " * 1024, "same-origin"), (b"{", "same-origin")]:
            try:
                send_room(data, site)
                raise AssertionError("Invalid request accepted")
            except HTTPError as error:
                assert error.code in (400, 413)

        # Verify privacy-safe Prometheus metrics (OPS-03 + runtime) with zero PII
        metrics_text = urllib.request.urlopen("http://127.0.0.1:19091/metrics").read().decode()
        assert 'bf_web_requests_total{outcome="good"} 1' in metrics_text
        assert "bf_rooms_active 1" in metrics_text
        assert "bf_room_players_active 1" in metrics_text
        assert 'bf_room_actions_total{action="create",outcome="ok"} 1' in metrics_text
        assert "bf_room_action_duration_seconds_count" in metrics_text
        assert "bf_process_resident_memory_bytes" in metrics_text
        assert "Secret" not in metrics_text
        assert created["code"] not in metrics_text

        # Verify per-IP rate limiting triggers 429 cleanly
        hit_429 = False
        for i in range(15):
            try:
                send_room(json.dumps({"action": "create", "name": f"U{i}", "avatar": 0}).encode())
            except HTTPError as error:
                if error.code == 429:
                    hit_429 = True
                    break
        assert hit_429, "Expected per-IP room_create rate limit (429)"

        time.sleep(0.15)
        assert signals.empty(), "Room data must not reach OTLP"
        print("Telemetry isolation, room metrics, security headers and rate limiting passed")
    finally:
        app.terminate()
        app.wait(timeout=5)
        collector.shutdown()
