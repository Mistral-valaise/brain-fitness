/**
 * Per-client sliding-window rate limiter with bounded memory (SEC-01).
 * Protects room creation, 6-char room code/password guessing, rapid actions,
 * SSE stream exhaustion, and telemetry endpoints against single-client abuse.
 */
export const DEFAULT_LIMITS = {
  room_create: { max: 12, windowMs: 60_000 },
  room_join: { max: 24, windowMs: 60_000 },
  room_action: { max: 120, windowMs: 10_000 },
  room_stream: { max: 16, windowMs: 60_000 },
  signal: { max: 60, windowMs: 10_000 },
};

export function createRateLimiter(
  limits = DEFAULT_LIMITS,
  now = Date.now,
  maxKeys = 5000,
) {
  const buckets = new Map();

  function sweep(ts) {
    if (buckets.size < maxKeys) return;
    for (const [k, entry] of buckets) {
      if (ts - entry.lastSeen > 120_000) buckets.delete(k);
    }
    // Hard cap fallback: evict oldest keys if still above limit.
    while (buckets.size >= maxKeys) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  function check(scope, clientKey) {
    const rule = limits[scope];
    if (!rule) return { ok: true, retryAfter: 0 };
    const ts = now();
    const key = `${scope}:${clientKey || "unknown"}`;
    let entry = buckets.get(key);
    if (!entry) {
      sweep(ts);
      entry = { hits: [], lastSeen: ts };
      buckets.set(key, entry);
    }
    const cutoff = ts - rule.windowMs;
    while (entry.hits.length && entry.hits[0] <= cutoff) entry.hits.shift();
    entry.lastSeen = ts;
    if (entry.hits.length >= rule.max) {
      const retryMs = Math.max(1000, entry.hits[0] + rule.windowMs - ts);
      return { ok: false, retryAfter: Math.ceil(retryMs / 1000) };
    }
    entry.hits.push(ts);
    return { ok: true, retryAfter: 0 };
  }

  return { check, size: () => buckets.size };
}

/**
 * Extracts a bounded client identifier from proxy headers or socket address.
 * Never logged or exported in telemetry; used strictly in memory for fairness.
 */
export function clientKeyFromRequest(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  return String(req.socket?.remoteAddress || "local").slice(0, 64);
}
