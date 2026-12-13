"""Integration check with a local OTLP/HTTP capture endpoint."""
import http.server
import json
import os
import queue
import subprocess
import threading
import time
import urllib.request
from urllib.error import URLError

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
        urllib.request.urlopen("http://127.0.0.1:18080/app.js?score=secret").read()
        payload = dict(signals.get(timeout=5) for _ in range(2))
        assert "secret" not in json.dumps(payload) and "score" not in json.dumps(payload)
        span = payload["/v1/traces"]["resourceSpans"][0]["scopeSpans"][0]["spans"][0]
        log = payload["/v1/logs"]["resourceLogs"][0]["scopeLogs"][0]["logRecords"][0]
        assert span["traceId"] == log["traceId"] and span["spanId"] == log["spanId"]
        attrs = {a["key"]: a["value"] for a in span["attributes"]}
        assert attrs["http.route"]["stringValue"] == "/app.js"
        assert int(attrs["http.response.body.size"]["intValue"]) > 0
        assert 'bf_web_requests_total{outcome="good"} 1' in urllib.request.urlopen(
            "http://127.0.0.1:19091/metrics").read().decode()
    finally:
        app.terminate()
        app.wait(timeout=5)
        collector.shutdown()
