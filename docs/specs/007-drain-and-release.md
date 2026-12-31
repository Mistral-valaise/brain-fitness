# GAME-02 / REL-01..04 · Drain-safe single-replica rollouts and calculated releases

## Rollout admission safety

**SEC-02**: Control is opt-in and must fail closed with missing or malformed configuration. With the gate enabled, all internal drain methods require a valid bearer token; missing/wrong tokens return 401 before mutation. The metrics-only mode returns 404 for drain routes and keeps unauthenticated metrics private to the collector. No credentials enter telemetry or public routes. The PreSync Job and app use the same existing Secret. Existing drain/leave/expiry semantics remain unchanged; migration and rollback use a planned idle window where necessary.

Brain Fitness runs as a single replica (`replicas: 1`, `strategy: Recreate`) with in-memory rooms and a 90-second player presence timeout (`PRESENCE_TIMEOUT_MS = 90_000`).

1. **Internal-only control plane**: Drain endpoints (`GET /internal/drain`, `POST /internal/drain/lock`, `POST /internal/drain/unlock`) are served exclusively on the internal metrics/admin port (`9091`). The public HTTP port (`8080`) always returns `404` for `/internal/*`.
2. **Atomic admission block**: Once locked, `POST /room` with `action: "create"` is rejected atomically with HTTP `503`, `Retry-After: 30`, and `{"error":"draining"}`. Clients display a localized status message across `de`, `en`, `fr`, and `es`.
3. **Active session preservation**: Existing rooms continue unaffected while draining — players can answer, finish playlists, explicitly `leave`, reconnect via `resume` within the 90-second presence window, and receive SSE updates on `/room/stream`.
4. **Safe transition & auto-release**: `safeToRollout` becomes `true` only when `draining === true` and `activeRooms === 0`. Every drain lock has a bounded TTL (maximum 30 minutes per attempt) and automatically releases on expiry or explicit `POST /internal/drain/unlock` (e.g. on hook cancellation).
5. **Fail-closed unknown state**: The optional Argo CD `PreSync` drain-gate hook refuses to proceed whenever the drain endpoint is unreachable or returns an unexpected status, deferring the rollout for retry. The first upgrade requires an idle window.
6. **OpenShift compatibility**: Both the observability chart (`deploy/obs`) and the standalone chart (`deploy/helm/brain-fitness` with `openShift: true`) support arbitrary UIDs, `runAsNonRoot: true`, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, and `capabilities.drop: [ALL]`.

## Calculated semantic releases

1. Commits since the last `v*` tag determine the next SemVer bump:
   - Breaking change (`!:` or `BREAKING CHANGE:`) → `major`
   - `feat` → `minor`
   - `fix`, `perf`, `security`, `refactor`, `revert` → `patch`
   - Pure `docs`, `test`, `ci`, `chore`, `style`, `build` → skipped (`release=false`)
   - No prior `v*` tag → bootstraps `1.0.0`
2. `package.json`, `deploy/helm/brain-fitness/Chart.yaml`, `deploy/obs/Chart.yaml`, `CHANGELOG.md`, and the Git tag remain synchronized and checked in CI (`node scripts/release-prepare.mjs --check`).
3. Release publication (`release.yml`) builds multi-arch `linux/amd64` and `linux/arm64` once per `main` commit, runs unit/integration/browser/container/Helm gates, scans with Trivy, attaches SPDX SBOM and build provenance, signs and verifies with keyless Cosign, pushes the OCI Helm chart, and verifies anonymous pull by digest before creating the GitHub Release.
