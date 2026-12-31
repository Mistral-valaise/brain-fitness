# Security and privacy

## Reporting

Send a minimal reproduction privately to the maintainers through GitHub private vulnerability reporting if available. Include the commit and affected deployment mode. Redact route credentials, tokens, room codes, personal data and cluster identifiers. Use local disposable rooms for testing.

## Data handling

| Data | Location and visibility | Lifetime |
| --- | --- | --- |
| Solo history, preferences, skill profile, puzzle state | Browser `localStorage` (`brain-fitness-v1`, `bf-prefs`) | Until site data is cleared |
| Anonymous player profile (nickname + avatar parts) | Browser `localStorage` (`brain-fitness-profile-v1`) | Until site data is cleared |
| Room reconnect session (`code`, `token`) | Tab `sessionStorage` (`bf-room-session-v1`) | Cleared on leave, expiry, or tab close |
| Invitation code & QR code | 6-char code in URL fragment (`#room=XXXXXX`), never includes passwords or tokens | Valid until the room closes or expires (max 1 hour) |
| Room password (optional) | Salted `scrypt` hash in server memory only; verified via `crypto.timingSafeEqual` | Discarded when room closes or expires |
| Nickname, avatar, score and time | Server memory (`InMemoryRoomStore`) and participants' live snapshots | Until leave, kick, expiry (90s idle / 1h max) or restart |
| Technical & room metrics | Observed profile only (`:9091/metrics`). Zero PII, room codes, names, passwords or answers | Depends on Prometheus retention |

## Trust boundaries & safeguards

- **Drain administration (`SEC-02`)**: Drain control is off by default, including in the observed profile. Enable explicitly with `DRAIN_CONTROL=on` and a randomly generated `DRAIN_TOKEN` (at least 32 URL-safe characters). Every drain request requires a bearer token; invalid or absent credentials receive 401 without changing state. Metrics remain unauthenticated on the private metrics port so collectors need no drain credentials. Never expose port 9091 publicly; enforce NetworkPolicy and transport protection on untrusted networks. The standalone Helm drain gate requires an existing Secret; see the [release guide](docs/release.md).

- **No accounts, no database required**: Anyone with the 6-character code (and optional room password) can join an unlocked lobby. Nicknames provide no identity proof; there is no chat or global directory.
- **Server authority**: Room tasks, grading (`gradeChoice`), points, speed bonuses, session progression, host permissions and rankings are computed exclusively on the server. Answer keys never leave the server.
- **No tokens in URLs**: Both control actions (`POST /room`) and live Server-Sent Event streams (`POST /room/stream`) pass credentials exclusively in the JSON request body with `Sec-Fetch-Site: same-origin` and `Cache-Control: no-store`.
- **Input & XSS hygiene**: Nicknames are restricted to 1–20 Unicode letters, marks, numbers, spaces, `_`, `-` and rejected if blank or duplicate (case-insensitive). All player-controlled strings are escaped via `esc()` or written via `textContent`. JSON payloads are strictly capped at 1024 bytes (including chunked streams).
- **Per-client rate limiting (`SEC-01`)**: `deploy/obs/ratelimit.mjs` enforces bounded-memory sliding-window per-IP limits across `room_create` (12/min), `room_join` (24/min — protecting 6-char codes and room passwords against brute force), `room_action` (120/10s), `room_stream` (16/min) and `signal` (60/10s), responding with HTTP `429 Too Many Requests` and `Retry-After`.
- **HTTP Security Headers**: Every response from `server.mjs` sets `Content-Security-Policy` (`default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- **Telemetry isolation (`OPS-03`)**: `/room` and `/room/stream` bypass OTLP trace/log emission completely. Prometheus exposes only bounded, low-cardinality operational metrics (`bf_rooms_active`, `bf_room_players_active`, `bf_room_streams_active`, `bf_room_actions_total{action,outcome}`, `bf_room_action_duration_seconds`, `bf_room_sessions_completed_total{mode}`, `bf_rate_limit_rejected_total{scope}`, and Node RSS/heap memory).
