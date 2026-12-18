import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

function listenRandom(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function attrMap(span) {
  const out = {};
  for (const { key, value } of span.attributes || []) {
    if ("stringValue" in value) out[key] = value.stringValue;
    else if ("intValue" in value) out[key] = Number(value.intValue);
    else if ("doubleValue" in value) out[key] = value.doubleValue;
    else if ("boolValue" in value) out[key] = value.boolValue;
  }
  return out;
}

test("OTLP server traces cover GET /, POST /room, POST /room/stream, propagate traceparent, suppress /healthz, and leak zero PII", async () => {
  const spans = [];
  const logs = [];
  const collector = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (req.url === "/v1/traces") {
          for (const rs of body.resourceSpans || []) {
            for (const ss of rs.scopeSpans || []) {
              for (const s of ss.spans || []) spans.push({ resource: rs.resource, span: s });
            }
          }
        } else if (req.url === "/v1/logs") {
          logs.push(body);
        }
      } catch {}
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  const otlpPort = await listenRandom(collector);
  const appPort = 39000 + Math.floor(Math.random() * 1000);
  const metricsPort = appPort + 1;

  const child = spawn("node", ["deploy/obs/server.mjs"], {
    env: {
      ...process.env,
      WEB_ROOT: "dist",
      PORT: String(appPort),
      METRICS_PORT: String(metricsPort),
      TELEMETRY: "on",
      OTLP: `http://127.0.0.1:${otlpPort}`,
      DEPLOYMENT_ENVIRONMENT: "test",
    },
    stdio: "ignore",
  });

  try {
    // Wait for server readiness
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${appPort}/healthz`);
        if (r.ok) break;
      } catch {}
      await delay(50);
    }

    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const parentSpanId = "00f067aa0ba902b7";
    const traceparent = `00-${traceId}-${parentSpanId}-01`;

    // 1. /healthz should NEVER emit a trace span
    const h = await fetch(`http://127.0.0.1:${appPort}/healthz`, {
      headers: { traceparent },
    });
    assert.equal(h.status, 200);

    // 2. GET / should propagate traceparent & enrich attributes
    const home = await fetch(`http://127.0.0.1:${appPort}/`, {
      headers: { traceparent, "x-forwarded-proto": "https" },
    });
    assert.equal(home.status, 200);

    // 3. POST /room (create) with sentinel player name & password — must trace & never leak PII
    const createRes = await fetch(`http://127.0.0.1:${appPort}/room`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        traceparent,
        "x-forwarded-proto": "https",
      },
      body: JSON.stringify({
        action: "create",
        name: "SentinelPlayerName",
        password: "SentinelRoomPassword123",
        avatar: { body: 1, eyes: 2, mouth: 3, accessory: 4 },
        settings: { playlist: [0, 2], questionsPerGame: 5 },
      }),
    });
    assert.equal(createRes.status, 200);
    const created = await createRes.json();
    assert.ok(created.code && created.token);

    // 4. POST /room/stream — connect and close quickly, should emit room.stream span
    const ac = new AbortController();
    const streamPromise = fetch(`http://127.0.0.1:${appPort}/room/stream`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        traceparent,
      },
      body: JSON.stringify({ code: created.code, token: created.token }),
      signal: ac.signal,
    }).then(async (r) => {
      const reader = r.body.getReader();
      await reader.read();
      ac.abort();
    }).catch(() => {});
    await streamPromise;

    // Wait briefly for async OTLP HTTP posts to land
    await delay(250);

    // Assertions
    assert.equal(
      spans.filter((e) => e.span.name.includes("/healthz")).length,
      0,
      "/healthz must not produce trace spans",
    );

    const homeEntry = spans.find((e) => e.span.name === "GET /");
    assert.ok(homeEntry, "GET / span expected");
    assert.equal(homeEntry.span.traceId, traceId);
    assert.equal(homeEntry.span.parentSpanId, parentSpanId);
    const homeAttrs = attrMap(homeEntry.span);
    assert.equal(homeAttrs["url.scheme"], "https");
    assert.equal(homeAttrs["network.protocol.name"], "http");
    assert.equal(homeAttrs["bf.rooms.active"], 0);

    const roomEntry = spans.find((e) => e.span.name === "POST /room");
    assert.ok(roomEntry, "POST /room span expected");
    assert.equal(roomEntry.span.traceId, traceId);
    assert.equal(roomEntry.span.parentSpanId, parentSpanId);
    const roomAttrs = attrMap(roomEntry.span);
    assert.equal(roomAttrs["bf.room.action"], "create");
    assert.equal(roomAttrs["bf.room.outcome"], "ok");
    assert.equal(roomAttrs["bf.rooms.active"], 1);
    assert.equal(roomAttrs["url.scheme"], "https");

    const streamEntry = spans.find((e) => e.span.name === "POST /room/stream");
    assert.ok(streamEntry, "POST /room/stream span expected");
    assert.equal(streamEntry.span.traceId, traceId);
    const streamAttrs = attrMap(streamEntry.span);
    assert.equal(streamAttrs["bf.sse.close_reason"], "client_close");
    assert.ok(streamAttrs["bf.sse.frames_sent"] >= 1);

    // Privacy invariant: zero sentinel player/room/password data anywhere in exported spans or logs
    const serialized = JSON.stringify({ spans, logs });
    assert.ok(!serialized.includes("SentinelPlayerName"), "player name leaked!");
    assert.ok(!serialized.includes("SentinelRoomPassword123"), "password leaked!");
    assert.ok(!serialized.includes(created.code), "room code leaked!");
  } finally {
    child.kill("SIGTERM");
    collector.close();
  }
});
