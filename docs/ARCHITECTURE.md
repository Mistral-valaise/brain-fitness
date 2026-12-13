# Architecture and decisions

## Deployment boundaries

```mermaid
flowchart TD
  Phone[Browser] --> Store[(Local progress)]
  Phone -->|Static profile| Static[NGINX]
  Phone -->|Node profile| Web[Web gateway]
  Web -->|POST /room| Rooms[In-process room engine]
  Web -->|OTLP logs and traces| C[Collector]
  C -->|Scrape 9091| Web
  P[Prometheus] -->|Scrape 8889| C
  C --> L[Loki]
  C --> T[Tempo]
  T -->|Service graphs and exemplars| P
  G[Grafana] --> P
  G --> L
  G --> T
```

Solo needs only compiled ES modules and CSS. The static and observed OpenShift routes are distinct origins. Local storage stays on its original origin. The local room server serves the same modules with bf-rooms enabled and telemetry off. The observed Helm release adds bf-signals and the bottom half of the diagram. See [the deployment guide](../deploy/OBSERVABILITY.md) for ports, routes, probes, dashboards, storage and rollback.

## Module ownership

| Source | Responsibility | Boundary |
| --- | --- | --- |
| src/app.ts, lang.ts | Top-level phase, language, daily flow, storage migrations | Dispatch actions and release the outgoing activity |
| src/game.ts, progress.ts | Generate exercises, adjust levels, compute local streaks | No I/O. Both Node and browser use the compiled question function |
| src/studio.ts, puzzles.ts | Themes, sound preference, Orbit Merge and Sudoku | Boards persist per game and level |
| src/lab.ts, breath.ts | N-back, ink-color tasks, elapsed breathing state, phase synthesis and wake lock | Monotonic time, explicit cleanup |
| src/guide.ts, icons.ts | Help topics, Home, exercise clocks, SVG assets | No answers or room secrets in a guide |
| src/room.ts | Lobby, share URL, heartbeat, active tasks, standings | Server snapshots replace authoritative state. Only selections remain local |
| deploy/obs/rooms.mjs | Generate a shared list, validate actions, grade, rank, expire | One process, injected question generator and clock for tests |
| src/signals.ts, deploy/obs/server.mjs | Consent, allowed static files, technical telemetry | Route room requests before telemetry handlers |

## Decisions and failure modes

1. **Keep the static build usable.** Capability tags in served HTML enable the optional features. No build-time environment file and no account dependency. A static deployment has no room endpoint.
2. **Use one server clock.** The server creates a task list once per run and sends each player only their current task. Time is measured at answer receipt. Polling over ordinary same-origin HTTPS avoids connection upgrade configuration in the sandbox. At idle a full room generates roughly 9.4 polls per second. Round-trip time and poll intervals affect display and tie breaks. This is a casual competition.
3. **Keep room state ephemeral.** The Node process stores a map with bounded lifetime, capacity and payloads. One replica and Recreate avoid routing peers to different maps. Restarts and rollbacks erase rooms and briefly interrupt the web route. Never scale this deployment until atomic shared storage, expiration and recovery are designed. No database or PVC is needed for play.
4. **Separate clocks and lifecycles.** Solo uses performance.now. The breathing state derives from elapsed time so a delayed tick does not add whole lost phases. Pause freezes elapsed time. Pending wake requests are invalidated on release. Dimming changes CSS only. The room server's clock is independent of device clocks.
5. **Protect active play from telemetry failures.** The observed server limits concurrent exports. The room endpoint bypasses request telemetry. The current dashboards cannot prove joins or answer submissions work. A separate bounded outcome counter and synthetic two-player check are tracked in OPS-03.

## Change and recovery

For a new client module update both staging scripts and the server allowlist. For a protocol change update the [wire contract](specs/005-training-rooms.md), validations and mixed-version behavior first. Existing tabs may run a prior bundle after deployment. Ask players to refresh after an upgrade. Test rollback with disposable data and check both the solo and room entry paths. Prometheus persistence cannot restore gameplay.
