import { engine } from "./rooms.mjs";
import { clientKeyFromRequest, createRateLimiter } from "./ratelimit.mjs";
import { pathToFileURL } from "node:url";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";

const APP_VERSION = "1.2.0";
const MAX_ROOM_BYTES = 1024;
const root = process.env.WEB_ROOT || "/web";
const observed = process.env.TELEMETRY !== "off";
const drainEnabled = process.env.DRAIN_CONTROL === "on";
const drainToken = process.env.DRAIN_TOKEN || "";
if (drainEnabled && !/^[A-Za-z0-9._~-]{32,}$/.test(drainToken))
  throw new Error("DRAIN_CONTROL=on requires a DRAIN_TOKEN of at least 32 URL-safe characters");
const hash = (value) => createHash("sha256").update(value).digest();
const drainAuthHash = drainEnabled ? hash("Bearer " + drainToken) : null;
const games = process.env.GAME_EVENTS === "true";

const DEFAULT_ASSETS = [
  "index.html",
  "style.css",
  "app.js",
  "avatar.js",
  "breath.js",
  "dom.js",
  "footer.js",
  "game.js",
  "games-extra.js",
  "guide.js",
  "icons.js",
  "lab.js",
  "lang.js",
  "podium.js",
  "profile.js",
  "progress.js",
  "puzzles.js",
  "qr.js",
  "room.js",
  "signals.js",
  "studio.js",
];

function loadAssetList() {
  for (const candidate of [
    join(root, "assets.json"),
    join(process.cwd(), "deploy", "assets.json"),
  ]) {
    if (existsSync(candidate)) {
      try {
        const parsed = JSON.parse(readFileSync(candidate, "utf8"));
        if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) {
          return parsed;
        }
      } catch {}
    }
  }
  return DEFAULT_ASSETS;
}

const files = new Map(
  loadAssetList().map((name) => ["/" + name, readFileSync(join(root, name), "utf8")]),
);
files.set(
  "/",
  files
    .get("/index.html")
    .replace(
      "<head>",
      '<head><meta name="bf-rooms" content="1">' +
        (observed
          ? `<meta name="bf-signals" content="${games ? "opt-in" : "technical"}">`
          : ""),
    ),
);
files.set("/index.html", files.get("/"));

const ROOM_ACTIONS = [
  "create",
  "join",
  "resume",
  "peek",
  "settings",
  "password",
  "role",
  "kick",
  "start",
  "answer",
  "next_session",
  "poll",
  "again",
  "leave",
  "other",
];
const ROOM_OUTCOMES = ["ok", "rejected", "rate_limited", "error"];
const roomActionCounts = {};
for (const a of ROOM_ACTIONS) {
  for (const o of ROOM_OUTCOMES) roomActionCounts[`${a}|${o}`] = 0;
}
const roomDurBounds = [0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, Infinity];
const roomDurBuckets = roomDurBounds.map(() => 0);
let roomDurSum = 0;
let roomDurCount = 0;
const roomSessionsCompleted = { single: 0, playlist: 0 };
const rateLimitRejected = {
  room_create: 0,
  room_join: 0,
  room_action: 0,
  room_stream: 0,
  signal: 0,
};

const { question } = await import(pathToFileURL(join(root, "game.js")));
const roomEngine = engine(question, Date.now, {
  onEvent(name, detail) {
    if (name === "session_complete") {
      const mode = detail?.mode === "playlist" ? "playlist" : "single";
      roomSessionsCompleted[mode]++;
    }
  },
});
setInterval(() => roomEngine.expire(), 60_000).unref();
setInterval(() => roomEngine.tick(), 500).unref();

const limiter = createRateLimiter();

const events = [
  "ready",
  "error",
  ...(games ? ["exercise", "daily", "orbit", "sudoku"] : []),
];
const counts = Object.fromEntries(events.map((x) => [x, 0]));
const web = { good: 0, bad: 0 };
const requests = { "2xx": 0, "4xx": 0, "5xx": 0 };
let dropped = 0,
  inflight = 0,
  budget = 60;
setInterval(() => (budget = 60), 1000).unref();
const boundaries = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, Infinity];
const buckets = boundaries.map(() => 0);
let sum = 0;

function observeRoomAction(action, outcome, seconds) {
  const a = ROOM_ACTIONS.includes(action) ? action : "other";
  const o = ROOM_OUTCOMES.includes(outcome) ? outcome : "error";
  roomActionCounts[`${a}|${o}`]++;
  roomDurSum += seconds;
  roomDurCount++;
  roomDurBounds.forEach((b, i) => {
    if (seconds <= b) roomDurBuckets[i]++;
  });
}

function metrics() {
  const st = roomEngine.stats();
  const drain = roomEngine.drainStatus();
  const mem = process.memoryUsage();
  const lines = [
    "# TYPE bf_web_requests_total counter",
    ...Object.entries(web).map(
      ([outcome, v]) => `bf_web_requests_total{outcome="${outcome}"} ${v}`,
    ),
    "# TYPE bf_http_requests_total counter",
    ...Object.entries(requests).map(
      ([k, v]) => `bf_http_requests_total{code="${k}"} ${v}`,
    ),
    "# TYPE bf_events_total counter",
    ...Object.entries(counts).map(
      ([k, v]) => `bf_events_total{event="${k}"} ${v}`,
    ),
    "# TYPE bf_export_failures_total counter",
    "bf_export_failures_total " + dropped,
    "# TYPE bf_ready_seconds histogram",
    ...boundaries.map(
      (b, i) =>
        `bf_ready_seconds_bucket{le="${b === Infinity ? "+Inf" : b}"} ${buckets[i]}`,
    ),
    "bf_ready_seconds_sum " + sum,
    "bf_ready_seconds_count " + counts.ready,
    "# TYPE bf_rooms_active gauge",
    `bf_rooms_active ${st.rooms}`,
    "# TYPE bf_drain_active gauge",
    `bf_drain_active ${drain.draining ? 1 : 0}`,
    "# TYPE bf_room_players_active gauge",
    `bf_room_players_active ${st.players}`,
    "# TYPE bf_room_streams_active gauge",
    `bf_room_streams_active ${st.streams}`,
    "# TYPE bf_room_actions_total counter",
    ...Object.entries(roomActionCounts)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => {
        const [action, outcome] = k.split("|");
        return `bf_room_actions_total{action="${action}",outcome="${outcome}"} ${v}`;
      }),
    "# TYPE bf_room_action_duration_seconds histogram",
    ...roomDurBounds.map(
      (b, i) =>
        `bf_room_action_duration_seconds_bucket{le="${b === Infinity ? "+Inf" : b}"} ${roomDurBuckets[i]}`,
    ),
    `bf_room_action_duration_seconds_sum ${roomDurSum}`,
    `bf_room_action_duration_seconds_count ${roomDurCount}`,
    "# TYPE bf_room_sessions_completed_total counter",
    ...Object.entries(roomSessionsCompleted).map(
      ([mode, v]) => `bf_room_sessions_completed_total{mode="${mode}"} ${v}`,
    ),
    "# TYPE bf_rate_limit_rejected_total counter",
    ...Object.entries(rateLimitRejected).map(
      ([scope, v]) => `bf_rate_limit_rejected_total{scope="${scope}"} ${v}`,
    ),
    "# TYPE bf_process_resident_memory_bytes gauge",
    `bf_process_resident_memory_bytes ${mem.rss}`,
    "# TYPE bf_process_heap_used_bytes gauge",
    `bf_process_heap_used_bytes ${mem.heapUsed}`,
    "",
  ];
  return lines.join("\n");
}

const serverResource = {
  attributes: [
    { key: "service.name", value: { stringValue: "brain-fitness" } },
    { key: "service.version", value: { stringValue: APP_VERSION } },
    ...(process.env.DEPLOYMENT_ENVIRONMENT
      ? [
          {
            key: "deployment.environment",
            value: { stringValue: process.env.DEPLOYMENT_ENVIRONMENT },
          },
        ]
      : []),
  ],
};
const scope = { name: "brain-fitness.web", version: APP_VERSION };

const TRACEPARENT_RE = /^00-([a-f0-9]{32})-([a-f0-9]{16})-([a-f0-9]{2})$/;
function parseTraceparent(header) {
  if (typeof header !== "string") return null;
  const m = TRACEPARENT_RE.exec(header.trim());
  if (!m || /^0+$/.test(m[1]) || /^0+$/.test(m[2])) return null;
  return m;
}

function schemeOf(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return proto === "https" ? "https" : "http";
}

function safeToken(val, fallback = "other") {
  return typeof val === "string" && /^[a-z0-9_-]{1,32}$/i.test(val)
    ? val.toLowerCase()
    : fallback;
}

function toOtlpAttr(key, value) {
  if (typeof value === "boolean") return { key, value: { boolValue: value } };
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value)
      ? { key, value: { intValue: String(value) } }
      : { key, value: { doubleValue: value } };
  }
  return { key, value: { stringValue: String(value) } };
}

async function send(path, body) {
  if (inflight >= 32) {
    dropped++;
    return;
  }
  inflight++;
  try {
    const r = await fetch(
      (process.env.OTLP || "http://bf-collector:4318") + "/v1/" + path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!r.ok) dropped++;
    await r.body?.cancel();
  } catch {
    dropped++;
  } finally {
    inflight--;
  }
}

function record(
  name,
  ms,
  status,
  context,
  client,
  route,
  method,
  duration,
  bytes,
  extra = {},
) {
  const end = BigInt(Date.now()) * 1000000n;
  const traceId = context?.[1] ?? randomBytes(16).toString("hex"),
    spanId = client ? context[2] : randomBytes(8).toString("hex");
  const error = status >= 500 || name === "error";
  const st = roomEngine.stats();
  const drain = roomEngine.drainStatus();
  const span = {
    name: client ? "POST /signal" : method + " " + route,
    kind: client ? 3 : 2,
    parentSpanId: client ? undefined : context?.[2],
    traceId,
    spanId,
    startTimeUnixNano: String(end - BigInt(Math.max(1, Math.round(ms * 1e6)))),
    endTimeUnixNano: String(end),
    status: { code: error ? 2 : 0 },
    attributes: [
      { key: "http.request.method", value: { stringValue: method } },
      { key: "http.route", value: { stringValue: route } },
      { key: "network.protocol.name", value: { stringValue: "http" } },
      { key: "bf.event", value: { stringValue: name } },
      { key: "service.version", value: { stringValue: APP_VERSION } },
      { key: "bf.rooms.active", value: { intValue: String(st.rooms) } },
      { key: "bf.players.connected", value: { intValue: String(st.players) } },
      { key: "bf.sse.streams.active", value: { intValue: String(st.streams) } },
      { key: "bf.draining", value: { boolValue: Boolean(drain.draining) } },
      ...(bytes === undefined
        ? []
        : [
            {
              key: "http.response.body.size",
              value: { intValue: String(bytes) },
            },
          ]),
      ...(name === "ready"
        ? [
            {
              key: "bf.browser.ready_ms",
              value: { intValue: String(duration) },
            },
          ]
        : []),
      ...(error
        ? [
            {
              key: "error.type",
              value: {
                stringValue:
                  name === "error" ? "browser_error" : String(status),
              },
            },
          ]
        : []),
      { key: "http.response.status_code", value: { intValue: String(status) } },
      ...Object.entries(extra)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => toOtlpAttr(k, v)),
    ],
  };
  const resource = client
    ? {
        attributes: [
          {
            key: "service.name",
            value: { stringValue: "brain-fitness-browser" },
          },
        ],
      }
    : serverResource;
  void send("traces", {
    resourceSpans: [{ resource, scopeSpans: [{ scope, spans: [span] }] }],
  });
  const log = {
    traceId,
    spanId,
    timeUnixNano: String(end),
    severityNumber: error ? 17 : 9,
    severityText: error ? "ERROR" : "INFO",
    attributes: span.attributes,
    body: { stringValue: name + " " + status },
  };
  void send("logs", {
    resourceLogs: [{ resource, scopeLogs: [{ scope, logRecords: [log] }] }],
  });
}

function setSecurityHeaders(res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
}

async function readJsonBounded(req, maxBytes = MAX_ROOM_BYTES) {
  if (Number(req.headers["content-length"]) > maxBytes) {
    return { status: 413 };
  }
  const parts = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > maxBytes) return { status: 413 };
    parts.push(part);
  }
  try {
    return { status: 200, data: JSON.parse(Buffer.concat(parts).toString()) };
  } catch {
    return { status: 400 };
  }
}

async function handleRoomPost(req, res) {
  const start = performance.now();
  const context = parseTraceparent(req.headers.traceparent);
  const scheme = schemeOf(req);
  const emitRoomSpan = (action, outcome, status, bytes, extra = {}) => {
    const safeAction = ROOM_ACTIONS.includes(action) ? action : "other";
    const safeOutcome = ROOM_OUTCOMES.includes(outcome) ? outcome : "error";
    const elapsedMs = performance.now() - start;
    observeRoomAction(safeAction, safeOutcome, elapsedMs / 1000);
    requests[Math.floor(status / 100) + "xx"]++;
    if (!observed) return;
    if (budget-- > 0) {
      record(
        "room." + safeAction,
        elapsedMs,
        status,
        context,
        false,
        "/room",
        req.method === "POST" ? "POST" : "_OTHER",
        undefined,
        bytes,
        {
          "url.scheme": scheme,
          "bf.room.action": safeAction,
          "bf.room.outcome": safeOutcome,
          ...extra,
        },
      );
    } else dropped++;
  };

  setSecurityHeaders(res);
  res.setHeader("Content-Type", "application/json");
  if (
    req.method !== "POST" ||
    !(req.headers["content-type"] || "").startsWith("application/json") ||
    !["same-origin", undefined].includes(req.headers["sec-fetch-site"])
  ) {
    emitRoomSpan("other", "rejected", 400, 2, { "bf.error.code": "bad_request" });
    return res.writeHead(400).end("{}");
  }

  const parsed = await readJsonBounded(req, MAX_ROOM_BYTES);
  if (parsed.status !== 200) {
    emitRoomSpan("other", "rejected", parsed.status, 2, {
      "bf.error.code": parsed.status === 413 ? "payload_too_large" : "invalid_json",
    });
    return res.writeHead(parsed.status).end("{}");
  }

  const body = parsed.data;
  const action = typeof body?.action === "string" ? body.action : "other";
  const scopeKey =
    action === "create"
      ? "room_create"
      : action === "join" || action === "peek"
        ? "room_join"
        : "room_action";
  const rl = limiter.check(scopeKey, clientKeyFromRequest(req));
  if (!rl.ok) {
    rateLimitRejected[scopeKey]++;
    const payload = JSON.stringify({ error: "rate_limited" });
    emitRoomSpan(action, "rate_limited", 429, Buffer.byteLength(payload), {
      "bf.error.code": "rate_limited",
    });
    res.setHeader("Retry-After", String(rl.retryAfter));
    return res.writeHead(429).end(payload);
  }

  try {
    const result = roomEngine.handle(body);
    const outcome = result?.error ? "rejected" : "ok";
    const status = result?.error === "draining" ? 503 : 200;
    const payload = JSON.stringify(result);
    const playlist = body?.settings?.playlist ?? body?.playlist ?? result?.room?.settings?.playlist;
    const modeCandidate =
      body?.mode ??
      result?.room?.mode ??
      (Array.isArray(playlist) ? (playlist.length > 1 ? "playlist" : "single") : undefined);
    const mode = modeCandidate === "playlist" || modeCandidate === "single" ? modeCandidate : undefined;
    const gameType =
      typeof body?.game === "string"
        ? safeToken(body.game)
        : typeof result?.room?.game === "string"
          ? safeToken(result.room.game)
          : undefined;
    emitRoomSpan(action, outcome, status, Buffer.byteLength(payload), {
      ...(result?.error ? { "bf.error.code": safeToken(result.error) } : {}),
      ...(mode ? { "bf.game.mode": mode } : {}),
      ...(gameType ? { "bf.game.type": gameType } : {}),
    });
    if (result?.error === "draining") {
      res.setHeader("Retry-After", "30");
      return res.writeHead(503).end(payload);
    }
    res.end(payload);
  } catch {
    const payload = JSON.stringify({ error: "server" });
    emitRoomSpan(action, "error", 500, Buffer.byteLength(payload), {
      "bf.error.code": "server",
    });
    res.writeHead(500).end(payload);
  }
}

async function handleRoomStream(req, res) {
  const start = performance.now();
  const context = parseTraceparent(req.headers.traceparent);
  const scheme = schemeOf(req);
  let framesSent = 0;
  let recorded = false;
  const emitStreamSpan = (status, closeReason) => {
    if (recorded) return;
    recorded = true;
    requests[Math.floor(status / 100) + "xx"]++;
    if (!observed) return;
    if (budget-- > 0) {
      record(
        "room.stream",
        performance.now() - start,
        status,
        context,
        false,
        "/room/stream",
        req.method === "POST" ? "POST" : "_OTHER",
        undefined,
        undefined,
        {
          "url.scheme": scheme,
          "bf.sse.close_reason": closeReason,
          "bf.sse.frames_sent": framesSent,
        },
      );
    } else dropped++;
  };

  setSecurityHeaders(res);
  if (
    req.method !== "POST" ||
    !(req.headers["content-type"] || "").startsWith("application/json") ||
    !["same-origin", undefined].includes(req.headers["sec-fetch-site"])
  ) {
    emitStreamSpan(400, "bad_request");
    return res.writeHead(400).end("{}");
  }
  const rl = limiter.check("room_stream", clientKeyFromRequest(req));
  if (!rl.ok) {
    rateLimitRejected.room_stream++;
    res.setHeader("Retry-After", String(rl.retryAfter));
    emitStreamSpan(429, "rate_limited");
    return res.writeHead(429).end(JSON.stringify({ error: "rate_limited" }));
  }
  const parsed = await readJsonBounded(req, MAX_ROOM_BYTES);
  if (parsed.status !== 200) {
    emitStreamSpan(parsed.status, "invalid_payload");
    return res.writeHead(parsed.status).end("{}");
  }
  const { code, token } = parsed.data || {};
  if (typeof code !== "string" || typeof token !== "string") {
    emitStreamSpan(400, "missing_credentials");
    return res.writeHead(400).end("{}");
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const sendFrame = (payload) => {
    if (res.writableEnded) return;
    framesSent++;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  const unsubscribe = roomEngine.subscribe(code, token, sendFrame);
  if (!unsubscribe) {
    sendFrame({ error: "gone" });
    emitStreamSpan(200, "room_gone");
    return res.end();
  }
  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    res.write(": ping\n\n");
  }, 15_000);
  heartbeat.unref();

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
    emitStreamSpan(200, "client_close");
  };
  req.on("close", cleanup);
  res.on("close", cleanup);
}

http
  .createServer((req, res) => {
    const path = (req.url || "/").split("?")[0];
    if (path === "/room") return void handleRoomPost(req, res);
    if (path === "/room/stream") return void handleRoomStream(req, res);
    if (path.startsWith("/internal/")) return res.writeHead(404).end();
    if (path === "/healthz") {
      res.setHeader("Cache-Control", "no-store");
      return res.end("ok");
    }

    const start = performance.now();
    const client = req.url === "/client-span";
    const context = parseTraceparent(req.headers.traceparent);
    const scheme = schemeOf(req);
    let event = "http",
      duration;

    res.on("finish", () => {
      const method = ["GET", "HEAD", "POST"].includes(req.method)
        ? req.method
        : "_OTHER";
      const route = files.has(path)
        ? path
        : path === "/signal" || client
          ? "/signal"
          : "unmatched";
      if (method === "GET" || method === "HEAD")
        web[res.statusCode < 400 ? "good" : "bad"]++;
      requests[Math.floor(res.statusCode / 100) + "xx"]++;
      if (!observed) return;
      if (budget-- > 0)
        record(
          event,
          event === "signal.fetch" ? duration : performance.now() - start,
          res.statusCode,
          context,
          event === "signal.fetch",
          route,
          method,
          duration,
          method === "GET" && files.has(path)
            ? Buffer.byteLength(files.get(path))
            : undefined,
          { "url.scheme": scheme },
        );
      else dropped++;
    });

    setSecurityHeaders(res);

    if (
      observed &&
      req.method === "POST" &&
      (req.url === "/signal" || client)
    ) {
      const rl = limiter.check("signal", clientKeyFromRequest(req));
      if (!rl.ok) {
        rateLimitRejected.signal++;
        res.setHeader("Retry-After", String(rl.retryAfter));
        return res.writeHead(429).end();
      }
      if (
        req.headers["content-type"] !== "application/x-bf-event" ||
        !/^([1-9]|1\d)$/.test(req.headers["content-length"] || "") ||
        !["same-origin", undefined].includes(req.headers["sec-fetch-site"])
      )
        return res.writeHead(400).end();
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        if (client) {
          if (!context || !/^\d{1,5}$/.test(body) || Number(body) > 60000)
            return res.writeHead(400).end();
          duration = Number(body);
          event = "signal.fetch";
          return res.writeHead(204).end();
        }
        const match = /^ready:(\d{1,5})$/.exec(body);
        if (match && Number(match[1]) <= 60000) {
          duration = Number(match[1]);
          sum += duration / 1000;
          boundaries.forEach((b, i) => {
            if (duration <= b * 1000) buckets[i]++;
          });
          event = "ready";
        } else if (events.includes(body) && body !== "ready") event = body;
        else return res.writeHead(400).end();
        counts[event]++;
        res.writeHead(204).end();
      });
      return;
    }

    if (!["GET", "HEAD"].includes(req.method) || !files.has(path))
      return res.writeHead(404).end();
    res.setHeader(
      "Content-Type",
      (path.endsWith(".js")
        ? "text/javascript"
        : path.endsWith(".css")
          ? "text/css"
          : "text/html") + "; charset=utf-8",
    );
    res.end(files.get(path));
  })
  .listen(Number(process.env.PORT || 8080));

async function handleInternal(req, res) {
  const path = (req.url || "/").split("?")[0];
  res.setHeader("Cache-Control", "no-store");
  if (observed && req.method === "GET" && path === "/metrics") {
    res.setHeader("Content-Type", "text/plain; version=0.0.4");
    return res.end(metrics());
  }
  if (!drainEnabled || !["/internal/drain", "/internal/drain/lock", "/internal/drain/unlock"].includes(path))
    return res.writeHead(404).end();
  if (!timingSafeEqual(drainAuthHash, hash(req.headers.authorization || ""))) {
    res.setHeader("WWW-Authenticate", "Bearer");
    return res.writeHead(401).end();
  }
  if (req.method === "GET" && path === "/internal/drain") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(roomEngine.drainStatus()));
  }
  if (req.method === "POST" && path === "/internal/drain/lock") {
    res.setHeader("Content-Type", "application/json");
    let opts = {};
    if (Number(req.headers["content-length"] || 0) > 0) {
      const parsed = await readJsonBounded(req, MAX_ROOM_BYTES);
      if (parsed.status !== 200) return res.writeHead(parsed.status).end("{}");
      if (parsed.data && typeof parsed.data === "object") opts = parsed.data;
    }
    return res.end(JSON.stringify(roomEngine.lockDrain(opts)));
  }
  if (req.method === "POST" && path === "/internal/drain/unlock") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(roomEngine.unlockDrain()));
  }
  return res.writeHead(404).end();
}

if (observed || drainEnabled)
  http
    .createServer((req, res) => void handleInternal(req, res))
    .listen(Number(process.env.METRICS_PORT || 9091));
