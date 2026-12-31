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


with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Receiver) as collector:
    threading.Thread(target=collector.serve_forever, daemon=True).start()
    env = dict(os.environ, PORT="18080", METRICS_PORT="19091", WEB_ROOT="dist",
               OTLP=f"http://127.0.0.1:{collector.server_port}", DRAIN_CONTROL="on",
               DRAIN_TOKEN="fixture-drain-token-not-a-real-secret-0001")
    auth = {"Authorization": "Bearer " + env["DRAIN_TOKEN"]}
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

        # Drain and verify privacy-safe /room OTLP spans (zero player names or room codes)
        time.sleep(0.15)
        room_signals = []
        while not signals.empty():
            room_signals.append(signals.get_nowait())
        room_dump = json.dumps(room_signals)
        assert any(p == "/v1/traces" for p, _ in room_signals), "Expected /room OTLP trace spans"
        assert "Secret" not in room_dump, "Player name must not leak into OTLP"
        assert created["code"] not in room_dump, "Room code must not leak into OTLP"
        assert '"bf.room.action"' in room_dump and '"create"' in room_dump

        # Verify privacy-safe Prometheus metrics (OPS-03 + runtime) with zero PII
        metrics_text = urllib.request.urlopen("http://127.0.0.1:19091/metrics").read().decode()
        assert 'bf_web_requests_total{outcome="good"} 1' in metrics_text
        assert "bf_rooms_active 1" in metrics_text
        assert "bf_drain_active 0" in metrics_text
        assert "bf_room_players_active 1" in metrics_text
        assert 'bf_room_actions_total{action="create",outcome="ok"} 1' in metrics_text
        assert "bf_room_action_duration_seconds_count" in metrics_text
        assert "bf_process_resident_memory_bytes" in metrics_text
        assert "Secret" not in metrics_text
        assert created["code"] not in metrics_text

        # Verify drain endpoints are strictly internal-only (404 on public port 8080, zero OTLP leakage)
        for bad_path in ("/internal/drain", "/internal/drain/lock", "/internal/drain/unlock"):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:18080{bad_path}", timeout=2)
                raise AssertionError(f"Public port exposed {bad_path}")
            except HTTPError as error:
                assert error.code == 404
        assert signals.empty(), "Internal drain probes must not reach OTLP"

        # Lock drain on internal port 9091 while room is active -> new rooms get 503
        lock_req = urllib.request.Request(
            "http://127.0.0.1:19091/internal/drain/lock",
            b'{"reason":"integration-test","ttlMs":60000}',
            {"Content-Type": "application/json", **auth},
        )
        lock_state = json.load(urllib.request.urlopen(lock_req, timeout=2))
        assert lock_state["draining"] is True and lock_state["safeToRollout"] is False
        assert "bf_drain_active 1" in urllib.request.urlopen("http://127.0.0.1:19091/metrics").read().decode()

        try:
            send_room(b'{"action":"create","name":"Blocked","avatar":1}')
            raise AssertionError("Expected 503 while draining")
        except HTTPError as error:
            assert error.code == 503
            assert error.headers.get("Retry-After") == "30"
            assert json.loads(error.read().decode())["error"] == "draining"

        # Existing room can still leave -> safeToRollout flips true
        leave_body = json.dumps({"action": "leave", "code": created["code"], "token": created["token"]}).encode()
        assert json.load(send_room(leave_body))["left"] is True
        after_leave = json.load(urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:19091/internal/drain", headers=auth), timeout=2))
        assert after_leave["safeToRollout"] is True and after_leave["activeRooms"] == 0

        # Unlock restores room creation cleanly
        unlock_req = urllib.request.Request("http://127.0.0.1:19091/internal/drain/unlock", b"", headers=auth, method="POST")
        assert json.load(urllib.request.urlopen(unlock_req, timeout=2))["draining"] is False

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
        tail_signals = []
        while not signals.empty():
            tail_signals.append(signals.get_nowait())
        tail_dump = json.dumps(tail_signals)
        assert "Secret" not in tail_dump, "Player name must not reach OTLP"
        assert "Blocked" not in tail_dump, "Blocked player name must not reach OTLP"
        assert created["code"] not in tail_dump, "Room code must not reach OTLP"
        assert "/internal/" not in tail_dump, "Internal drain routes must not reach OTLP"
        print("Telemetry isolation, room traces, room metrics, security headers and rate limiting passed")
    finally:
        app.terminate()
        app.wait(timeout=5)
        collector.shutdown()
