# Task ledger

Use stable IDs in PRs. Checked means implemented with the evidence listed. It does not imply a physical-device test or cluster rollout. For a new task write user behavior and failure cases, agree the scope, implement it, link a test or manual record, update this ledger and document rollback. Keep deferred product ideas separate from release checks.

## Inherited baseline

- [x] BASE-01 · Daily session, ten levels for five drills and local adaptation. See [generator tests](../../game.test.js) and [browser checks](../../tests/browser.py).
- [x] BASE-02 · Swipe and keyboard Orbit Merge, Sudoku notes and hints. See [board and puzzle tests](../../studio.test.js) and browser checks.
- [x] BASE-03 · Local history and streaks. See [date tests](../../progress.test.js).
- [x] BASE-04 · Opt-in events, OTLP correlation, Helm chart, Grafana Route and service graph provisioning. See [transport](../../tests/telemetry.py), [consent](../../tests/signals.py) and [manifest](../../tests/manifests.py) checks.
- [x] BASE-05 · Four-phase breathing math, N-back and color focus. See [phase tests](../../lab.test.js) and browser checks.
- [x] BASE-06 · Web and startup SLO definitions and dashboard. See [objectives](../../deploy/OBSERVABILITY.md#28-day-service-objectives). Long-window validation remains open.

## v0.5 implementation

- [x] UX-01 · P1. Keyboard-operable brand, localized help for all solo activities and room context, illustrated N-back example. See [guide](../../src/guide.ts) and [two-browser smoke test](../../tests/rooms.py).
- [x] UX-02 · P2. Elapsed clocks without deadlines and per-level N-back and color records. See [lab](../../src/lab.ts), [guide](../../src/guide.ts) and [browser checks](../../tests/browser.py).
- [x] UX-03 · P4. Phase-specific Web Audio, optional dimming and best-effort wake lock. See [breath guide](../../src/breath.ts) and mock wake-lock checks in tests/rooms.py.
- [x] ROOM-01 · P3, [R1–R3](005-training-rooms.md#acceptance-and-regression). Room identity, progression, replay protection, ranking, rematch and expiry. See [engine tests](../../rooms.test.js).
- [x] ROOM-02 · R4. Four-language UI, avatars, invitations, common start and live standings. German and French contexts complete the same stage in tests/rooms.py.
- [x] ROOM-03 · P5, R5. JSON bounds, telemetry isolation, single web replica and deployment assets. See tests/telemetry.py and tests/manifests.py under Helm 3 and 4.
- [x] DOC-01 · PRD, wire contract, architecture, security, patterns, agent entry point, screenshots and operator guidance. See [README](../../README.md).

## Outstanding release checks

- [ ] QA-01 · Device QA. Android Chrome and iOS Safari over HTTPS. Check audio comfort and mute during each phase, lock rejection, screen sleep, tab switching and a complete four-cycle session. Record browser versions and results.
- [ ] QA-02 · Accessibility. Test VoiceOver and TalkBack, 200% zoom, keyboard-only lobby and reduced motion in both themes. Review all translations with fluent users. Address focus loss on DOM replacement.
- [ ] OPS-01 · Sandbox operator. Deploy to a dedicated namespace. Open the public route on two devices, test eight participants, host loss, delayed polls, rematch and restart. Verify probes, Grafana and rollback. Record sanitized evidence.
- [ ] OPS-02 · Reliability. Validate both 28-day rules with known inputs, no traffic and counter resets. Confirm alerts and attribution in the running stack.
- [x] OPS-03 · Observability. Added low-cardinality room gauges (`bf_rooms_active`, `bf_room_players_active`, `bf_room_streams_active`), action counters/histograms (`bf_room_actions_total`, `bf_room_action_duration_seconds`), rate-limit rejections, Node RSS/heap gauges, 3rd 28-day SLO (`rooms >= 99.0%`), `BrainFitnessHighMemory` alert, and 4th Grafana dashboard (`bf-rooms`). Verified in `tests/telemetry.py`, `tests/manifests.py` and `tests/slo.py`.
- [x] SEC-01 · Per-client sliding-window rate limiting (`deploy/obs/ratelimit.mjs`), strict CSP/HTTP security headers, salted `scrypt` room passwords, MIT `LICENSE`. Verified in `extra.test.js` and `tests/telemetry.py`.
- [x] GAME-03 · Spatial Trail (Corsi Block, forward & reverse from level 6+) plus Schulte Grid, Color Shade, Reflex Go/No-Go and Memory Pairs (`src/games-extra.ts`). Verified in `game.test.js` and `rooms.test.js`.
- [x] ROOM-04 · Reconnect across reloads via tab `sessionStorage` (`resume` action within 90s presence window) + realtime SSE over `POST /room/stream` without URL tokens. Verified in `rooms.test.js` and `tests/rooms.py`.
- [x] ROOM-05 · Kritzel-style Training Rooms 2.0 (Avatar Builder, 6-char codes, local SVG QR code, 1–6 game playlist, spectator toggle, lock/password, kick, Top-3 animated podium). See [Spec 006](006-multi-game-rooms.md).
- [x] ROOM-06 · Keep the seat alive in idle lobby, playing and results using authenticated periodic polls while SSE remains connected. Added fake-clock server contract checks in `rooms.test.js` and browser presence checks in `tests/rooms.py`. Preserve the 90-second last-refresh reconnect window and absolute room TTL; server-only pings do not renew presence. CI and physical-device validation are tracked separately.

## Next proposals, pending product decisions

- [ ] GAME-01 · Shared Orbit Merge with a reproducible tile stream and move log. Decide how blocked boards and ties work before implementing.
- [ ] GAME-02 · Shared Sudoku with the same puzzle, independent boards and an explicit hint policy. No peer can edit another board.
- [ ] GAME-03 · Spatial trail. Replay a path across SVG stars, then reverse it on harder stages. Test path order and provide a non-motion mode.
- [ ] GAME-04 · Cooperative winter relay. Each guest completes a different five-question station to illuminate a shared constellation. Agree dropout and team scoring rules first. Keep breathing outside competition.
- [ ] ROOM-04 · Reconnect across reloads. Define a revocable, short-lived resume credential, expiry and device-sharing semantics before persisting anything.

- [ ] OPS-04 · [Standalone release](006-release.md). Run scripts/check-chart.sh under Helm 3 and 4 and scripts/smoke.sh. Record tag, platform digests, device results and rollback per [release guide](../release.md).
- [x] OPS-05 · Drain-safe single-replica rollouts. Internal-only `/internal/drain*` endpoints on port `9091`, atomic HTTP `503` rejection of new rooms during drain while preserving active rooms, explicit leave, 90s reconnect/cleanup, 30-minute lock auto-release, OpenShift `openShift=true` chart profile, and optional Argo CD `PreSync` drain-gate hook. Verified in `rooms.test.js`, `tests/telemetry.py`, `tests/rooms.py`, and `scripts/check-chart.sh`. See [007-drain-and-release](007-drain-and-release.md).
- [x] REL-01 · Calculated semantic release & supply-chain pipeline (`scripts/release-prepare.mjs`, `scripts/release.mjs`, `scripts/release.test.js`, `.github/workflows/prepare-release.yml`, `.github/workflows/release.yml`). Verified via `npm test` and `node scripts/release-prepare.mjs --check`.
- [x] MEDIA-01 · Repeatable two-browser multiplayer promo capture and ffmpeg render pipeline (`scripts/promo/`).

- [x] SEC-02 · Opt-in authenticated drain control and private metrics-only default; add missing/wrong token rejection, privacy and Helm Secret-reference regression checks. CI and cluster rollout evidence pending. See [spec 007](007-drain-and-release.md).
