# Drain-Safe Multiplayer Release & Maintenance UX Spec

Proposed · Refs #19 · reviewed baseline `0ea29d4`. Estimates and thresholds below are proposed test targets. No runtime change or measured result is claimed.

## 1. Repository Anchors, TypeScript Layout & Non-Duplication

- **Workflows**:
  - `.github/workflows/ci.yml` (`name: CI`, job `test`): PR/branch TypeScript compile and test verification.
  - `.github/workflows/prepare-release.yml` (`name: Prepare Release`, `workflow_dispatch`, job `prepare`): release preparation trigger.
  - `.github/workflows/release.yml` (`name: Release`, `push` on `branches: [main]` and `tags: ["v*"]`): staged pipeline `plan -> gates -> build -> container-smoke -> scan -> sign -> promote -> release`.
- **TypeScript Client (`src/room.ts`)**:
  - Source lives under `src/` (compiled to `dist` during build/test; edit `src/room.ts` only, never generated output).
  - Existing response handler already branches on `result.error === "draining"` and calls `notify(...)` with a 4-locale (`de|en|fr|es`) message, alongside `"name"`, `"password"` (`needsPassword = true; draw()`), `"locked"`, `"full"`, `"rate_limited"`, and room-not-found (`stopStream(); clearSession(); room = undefined; draw(); notify(...)`).
  - Existing state/race primitives: `active`, `ticket === epoch`, `busy`, `polling`, `isAnswer`/`inflightAnswerKey`, `passwordDraft`, `applySnapshot(result, isPoll)`, `showToast(tr(...), "ok")`.
- **Extend, Do Not Duplicate**:
  - Reuse `result.error === "draining"`, `tr(...)`, `notify(...)`, `draw()`, `stopStream()`, `clearSession()`, and `epoch`/`busy` guards.
  - Do not add a new maintenance error code, a second i18n mechanism, or a parallel polling loop. Preserve `"draining"` wire compatibility for older cached `src/room.ts` clients.

- Read `docs/specs/007-drain-and-release.md` before editing. The drain already exists. In `deploy/obs/rooms.mjs` see isDraining, drainStatus, lockDrain, unlockDrain and the create guard (around 495–616). In `deploy/obs/server.mjs` see HTTP mapping around 487, metrics around 177 and the internal listener around 726.
- `deploy/helm/brain-fitness/templates/drain-hook.yaml` already waits in PreSync. Keep control on internal port 9091, HTTP 404 on public control paths, 90-second resume window, 30-minute maximum lock and Retry-After 30. A client timeout cannot unlock the server.

## 3. Target Behavior

- **Finish Active Rooms & Reconnect (Server)**:
  - When drain mode activates, reject new room creation with existing `"draining"` error while continuing all active rooms (turns, polls, streams, snapshots) until completion.
  - Allow valid-session reconnects to existing active rooms during drain; reject only expired/missing rooms so clients take the existing `stopStream(); clearSession(); room = undefined; draw()` path.
- **Timeout Unlock (Server & Client)**:
  - **Server**: Bind drain to a hard TTL (max grace window). Keep the lock through cutover when active rooms reach zero. Abort the rollout if the TTL expires; provide an operator/abort unlock so a failed deploy cannot permanently block new rooms.
  - **Client (`src/room.ts`)**: Bound retry cooldown/lock with a client timeout unlock and existing `ticket === epoch` / `finally` resets (`busy = false`, `polling = false`, `inflightAnswerKey = ""`) so UI controls recover if a request stalls or drain ends.
- **Localized Maintenance UI, Retry & Solo (`src/room.ts`)**:
  - Extend `result.error === "draining"` to set a draining UI state rendered by `draw()` using existing 4-locale (`de|en|fr|es`) `tr(...)`/`notify(...)` patterns and no player-controlled markup.
  - Provide two keyboard-accessible actions: **Retry** (re-attempts room action after cooldown, clearing maintenance state via `notify("")` on success) and **Solo** (calls `stopStream()`, clears timers/maintenance state, restores focus, enters solo mode).
- **Server Privacy**:
  - Return constant-shape `{ error: "draining" }` (plus optional non-PII `retryAfterSec`); never expose room codes, active room rosters, player names, passwords, or session tokens in error bodies, drain endpoints, logs, or traces.
- **Rollout Proof**:
  - Record machine-verifiable rollout evidence per release: commit SHA, `v*` tag, image digest, drain start/end timestamps, active-room count reaching `0` (or TTL reason), blocked-create check, and zero-PII log assertion.

## 4. Implementation Tasks

- [ ] **Anchor Audit & Contract Confirmation**
  - [ ] Cover the existing room, internal listener and PreSync behavior above in `rooms.test.js`, `tests/rooms.py` and `tests/manifests.py` without duplicating existing error codes.
  - [ ] Audit `src/room.ts` around `result.error === "draining"`, `draw()`, `stopStream()`, `clearSession()`, and timer/focus lifecycles.
- [ ] **Server Drain, Reconnect & Timeout Unlock**
  - [ ] Gate new room creation with `"draining"` when drain is active while letting active rooms and valid-session reconnects finish.
  - [ ] Test the existing bounded drain TTL, zero-active-room completion signal, and explicit abort/unlock recovery path.
  - [ ] Scrub drain logs, traces, and payloads to ensure zero PII, credentials, or room identifiers are emitted.
- [ ] **Client Maintenance UX (`src/room.ts`)**
  - [ ] Extend `result.error === "draining"` and `draw()` with localized (`de|en|fr|es`) maintenance panel, **Retry**, and **Solo** controls.
  - [ ] Wire retry cooldown + timeout unlock while preserving `ticket === epoch`, `busy`, `polling`, and `inflightAnswerKey` invariants.
  - [ ] Verify **Solo** transition calls `stopStream()`, releases timers, restores focus, and works in narrow/wide layouts and both themes.
- [ ] **CI/Release Hardening & Rollout Proof**
  - [ ] Review cross-ref idempotency beyond the existing per-ref concurrency in `.github/workflows/release.yml` to eliminate `main`/`v*` races.
  - [ ] Add drain-mode tests in `.github/workflows/ci.yml` (`test`) and isolated container drain assertions in `.github/workflows/release.yml` (`container-smoke`).
  - [ ] Link image evidence to the release summary. Capture actual rollout proof in GitOps after deployment.

## 5. Reduce repeated work

- [ ] **AC-BF-09.** In `.github/workflows/ci.yml` scope push to main and keep pull_request. Today each same-repo PR push fires both. Retain the current test job, browser, telemetry, Helm and smoke checks. Verify one run for a PR revision and one on main. Document that branches without PRs use local checks.
  - [ ] Preserve the automatic release on a prepared main commit and manual tag recovery in `.github/workflows/release.yml`. Reuse `scripts/release.mjs` for one decision per version and immutable source SHA. Test main-first, tag-first, already published same digest and conflicting digest in `scripts/release.test.js`. Refuse conflicting targets. Keep scans, SBOM, signatures, OCI and anonymous-pull checks.
  - [ ] In `scripts/release-prepare.mjs` include `src/footer.ts`, `deploy/obs/server.mjs` and npm lock root metadata in the sync check. At review the footer says 1.0.0 while the server says 1.1.0. Use a single version source, regenerate lock metadata via npm and test a mismatched fixture. Preserve `rootDir: src` and flat dist assets.
- [ ] **AC-BF-10.** Exercise lock expiry between final poll and replacement. Require a remaining lock margin, explicit safeToRollout and zero active rooms. If the check cannot prove safety defer the update. A failed hook must never force a recreation.
  - [ ] In `src/room.ts` distinguish 503 with the draining payload from a generic unavailable gateway. Only retry create after a deliberate click. Never automatically repeat a successful or ambiguous mutation. Test double-clicks, offline responses and navigation in `tests/browser.py`.

## 6. Acceptance Test Cases & Verification

1. **AC-BF-01 · Active Room Completion**: Start a room, trigger drain; active players complete gameplay and receive `applySnapshot(result, isPoll)` with zero forced disconnects.
2. **AC-BF-02 · Blocked New Room + Localized UI**: Attempt creating a room while draining; server returns `"draining"`; `src/room.ts` renders localized (`de|en|fr|es`) maintenance UI with **Retry** and **Solo** actions.
3. **AC-BF-03 · Active Reconnect vs Expired Room**: Active participant drops and reconnects during drain -> resumes room; unknown/expired room -> runs `stopStream(); clearSession(); room = undefined; draw(); notify(...)`.
4. **AC-BF-04 · Retry & Timeout Unlock**: Retry during drain enforces cooldown, recovers automatically on timeout unlock or drain end, and succeeds with `notify("")` once drain clears.
5. **AC-BF-05 · Solo Fallback & Resource Cleanup**: Activating **Solo** from maintenance UI invokes `stopStream()`, clears timers, restores keyboard focus, and starts solo play across narrow/wide viewports and light/dark themes.
6. **AC-BF-06 · Server Drain Timeout Unlock**: Simulate stalled room past drain TTL and operator abort; verify drain unlocks cleanly without deadlocking new room creation.
7. **AC-BF-07 · Server Privacy Audit**: Inspect `"draining"` HTTP responses, drain status checks, logs, and traces; confirm zero player names, passwords, room codes, or tokens appear.
8. **AC-BF-08 · CI Race & Rollout Proof**: Run `npm test` (`.github/workflows/ci.yml` `test`) and `.github/workflows/release.yml` (`container-smoke`); verify simultaneous `main` + `v*` push executes one `promote`/`release` and outputs complete rollout proof.

## 7. SLIs, Security & Rollback

- **SLIs**:
  - Active-room abnormal drop rate during rollout: `0%` target.
  - Drain convergence time: `<=` configured drain TTL (`p99` tracked per release).
  - Post-unlock create-room error rate: `< 0.5%` within 5 minutes of readiness, showing sample size.
- **Security**:
  - Restrict drain toggle/status endpoints to internal/operator auth (prevent unauthenticated maintenance DoS).
  - Keep `"draining"` responses constant-shape (no room-existence or active-count leakage to public callers) and forbid player-controlled markup in `src/room.ts`.
- **Rollback**:
  - Trigger on `container-smoke` failure, drain stall past TTL, or active-room drop SLI breach.
  - Before replacement abort the hook, unlock and verify admission. After replacement use the same safe gate to restore previous signed GitOps pins. Verify reconnect, creation and log privacy. Never overwrite an existing release tag.

## 8. Verification

On Node 24 run `npm ci`, `npm test`, `node scripts/release-prepare.mjs --check`, `python3 tests/telemetry.py`, `bash scripts/check-chart.sh` and `bash scripts/smoke.sh` with CI dependencies. Capture `bf_drain_active`, elapsed drain seconds and bounded outcomes (safe, cancelled, expired, unknown). An expired lock is a failed rollout even if the group later finishes. Record a separate staging test and recovery time. Do not infer production safety from container tests.

## Agent execution contract

1. Read repository guidance and the linked issue. Confirm the current base, existing user edits and dependencies. Treat paths as anchors and check symbols again after rebasing.
2. Pick the first unblocked task. Cite its acceptance ID in a failing test, implement the smallest change and rerun that test plus the repository gates. Separate runtime and release changes. Leave unrelated edits intact.
3. For each change record the command, expected and actual output, revision, limitations and rollback. Use synthetic fixtures. Never include player content, credentials, personal identifiers or operational endpoints in published evidence.
4. For runtime telemetry use bounded outcome categories, service name, version and environment. Keep high-cardinality correlation in private traces. Test that unavailable telemetry leaves the primary user journey usable. Static-only clients use synthetic checks without a new tracking SDK.
5. Hand off the remaining task IDs and unresolved decisions to the next agent. Keep the issue open until implementation and acceptance evidence have been reviewed.
