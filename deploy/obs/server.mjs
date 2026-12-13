import { roomApi } from "./rooms.mjs";
import { pathToFileURL } from "node:url";
import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

const root = process.env.WEB_ROOT || "/web";
const rooms = roomApi(
  (await import(pathToFileURL(join(root, "game.js")))).question,
);
const observed = process.env.TELEMETRY !== "off";
const files = new Map(
  [
    "index.html",
    "app.js",
    "game.js",
    "studio.js",
    "signals.js",
    "icons.js",
    "lab.js",
    "guide.js",
    "breath.js",
    "room.js",
    "progress.js",
    "lang.js",
    "puzzles.js",
    "style.css",
  ].map((name) => ["/" + name, readFileSync(join(root, name), "utf8")]),
);
const games = process.env.GAME_EVENTS === "true";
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
function metrics() {
  return [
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
    "",
  ].join("\n");
}
const serverResource = {
  attributes: [
    { key: "service.name", value: { stringValue: "brain-fitness" } },
  ],
};
const scope = { name: "brain-fitness.web" };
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
) {
  const end = BigInt(Date.now()) * 1000000n;
  const traceId = context?.[1] ?? randomBytes(16).toString("hex"),
    spanId = client ? context[2] : randomBytes(8).toString("hex");
  const error = status >= 500 || name === "error";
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
      { key: "bf.event", value: { stringValue: name } },
      { key: "service.version", value: { stringValue: "0.5.0" } },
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
http
  .createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (path === "/room") return rooms(req, res);
    if (path === "/healthz") return res.end("ok");
    const start = performance.now();
    const client = req.url === "/client-span";
    const context = /^00-([a-f0-9]{32})-([a-f0-9]{16})-01$/.exec(
      req.headers.traceparent || "",
    );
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
          event === "http" ? null : context,
          event === "signal.fetch",
          route,
          method,
          duration,
          method === "GET" && files.has(path)
            ? Buffer.byteLength(files.get(path))
            : undefined,
        );
      else dropped++;
    });
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      observed &&
      req.method === "POST" &&
      (req.url === "/signal" || client)
    ) {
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
if (observed)
  http
    .createServer((req, res) => {
      if (req.url !== "/metrics") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/plain; version=0.0.4");
      res.end(metrics());
    })
    .listen(Number(process.env.METRICS_PORT || 9091));
