# Spec 006 · Multi-Game Training Rooms 2.0 (Kritzel-Style)

Supersedes [Spec 005](005-training-rooms.md) and completes `ROOM-04`, `GAME-03`, `OPS-03` and `SEC-01`.

## Overview

Training rooms allow 2–8 anonymous participants (plus optional spectators) to join via a short 6-character code, invite link or locally generated SVG QR code, customize an anonymous Kritzel-style SVG avatar, and play a curated **multi-game playlist of 1 to 6 cognitive disciplines** (chosen from all 12 scored games) culminating in an animated Top-3 **Podium** and per-game breakdown.

## Identity & Room Codes

- **Anonymous profile**: Stored locally in `localStorage` (`brain-fitness-profile-v1`). Consists of a sanitized nickname (1–20 Unicode letters, marks, numbers, spaces, `_`, `-`) and a 4-part SVG avatar (`body: 0..11`, `eyes: 0..7`, `mouth: 0..7`, `accessory: 0..7`). No accounts or database are required.
- **Room code**: 6 characters from the unambiguous alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (excluding `0`, `O`, `1`, `I`). Shared via `#room=XXXXXX`, direct code entry or a 100% local zero-dependency ISO/IEC 18004 SVG QR code (`src/qr.ts`).
- **Reconnect grace period (`ROOM-04`)**: The tab's `sessionStorage` stores `{ code, token }` so an accidental page reload within the 90-second presence timeout calls `resume` and restores the exact seat, score and step.

## State Machine

```mermaid
stateDiagram-v2
  [*] --> lobby: create
  lobby --> lobby: join / settings / password / role / kick
  lobby --> countdown: host starts (>=2 active players)
  countdown --> playing: start timestamp reached (3s)
  playing --> intermission: all active players done & more games left
  intermission --> countdown: host clicks Next or 8s elapsed
  playing --> results: all active players done on final game
  results --> lobby: host clicks Play again
```

## Lobby Configuration (Host)

| Setting | Values | Default |
|---|---|---|
| `playlist` | 1–6 unique discipline IDs (`0..11`) | `[2, 7, 9]` (Quick Mix) |
| `difficulty` | `easy`, `medium`, `hard`, `progressive` | `progressive` |
| `questionsPerGame` | `5`, `8`, `10` | `5` |
| `scoring` | `points` (accuracy + speed + streak), `classic` (accuracy → time) | `points` |
| `maxPlayers` | `2..8` | `8` |
| `locked` | `true \| false` | `false` |
| `password` | Optional 1–32 char string (salted `scrypt` hash, `timingSafeEqual`; never returned) | none |

## Realtime Transport & Security

- **Control actions**: `POST /room` (`application/json`, max 1024 bytes, `Sec-Fetch-Site: same-origin`, `Cache-Control: no-store`).
- **Live push stream**: `POST /room/stream` returns `text/event-stream` (`data: <snapshot>\n\n` + `: ping` keepalive every 15 s). Credentials (`code`, `token`) are sent exclusively in the POST JSON body — **never in URL query strings or proxy access logs**. Automatic fallback to `POST /room` (`poll`) if a stream closes. While SSE is open, a browser issues an authenticated poll at least every 30 seconds of request inactivity (subject to browser scheduling and network availability), including in lobby, playing and results. Server `: ping` frames are not evidence of client presence. A connected but idle player retains the seat through legitimate polls; a disconnected or suspended client expires 90 seconds after its last presence refresh. One tab closing does not invalidate another tab's authenticated polls. Explicit leave and the absolute one-hour room TTL are unchanged.
- **Per-client rate limiting (`SEC-01`)**: Sliding-window per-client buckets in `deploy/obs/ratelimit.mjs` (`room_create`, `room_join`, `room_action`, `room_stream`, `signal`) return HTTP `429` with `Retry-After`.
- **Storage abstraction**: Rooms are stored via `InMemoryRoomStore` (`deploy/obs/store.mjs`) so a future Redis/PostgreSQL adapter can be swapped in cleanly without altering room rules.
- **Privacy-safe telemetry (`OPS-03`)**: Room endpoints never emit OTLP traces/logs. Low-cardinality Prometheus metrics (`bf_rooms_active`, `bf_room_players_active`, `bf_room_streams_active`, `bf_room_actions_total{action,outcome}`, `bf_room_action_duration_seconds`, `bf_room_sessions_completed_total{mode}`, `bf_rate_limit_rejected_total{scope}`) power the `Brain Fitness · Rooms & Runtime` dashboard and 28-day `rooms` SLO (99.0%).
