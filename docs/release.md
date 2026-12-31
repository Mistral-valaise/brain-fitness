# OPS-04 · First standalone release

1. On a Mac with Node 24, [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/), Helm and [GitHub CLI](https://cli.github.com/), run from the project root.

   ```bash
   npm ci && npm test
   python3 tests/telemetry.py
   bash scripts/check-chart.sh
   bash scripts/smoke.sh
   docker run --rm --read-only --cap-drop ALL -p 127.0.0.1:8080:8080 brain-fitness:check
   ```

   Open http://localhost:8080 in two browser profiles. Create a room, join, finish a round and rematch. Stop with Ctrl-C. A restart clears rooms. If the image exits, check the asset list against dist and the server imports. Default telemetry is off.
2. Finish the [manual checks](specs/TASKS.md) and review [CI](https://github.com/Mistral-valaise/brain-fitness/actions). After the maintainer merges and main passes, tag the exact reviewed merge commit from a clean checkout. Stop for unexpected changes or an existing tag.

   ```bash
   git switch main && git pull --ff-only
   git status --short
   git log -1 --oneline
   git tag -a v1.0.0 -m 'Brain Fitness 1.0.0' && git push origin refs/tags/v1.0.0
   ```

3. In Actions, verify the tag run passed before announcing the [release](https://github.com/Mistral-valaise/brain-fitness/releases). Check both package visibilities in [Packages](https://github.com/Mistral-valaise?tab=packages). New packages may be private. Review contents before making the demo packages public. Check anonymous access and save the top-level digest.

   ```bash
   docker buildx imagetools inspect ghcr.io/mistral-valaise/brain-fitness:1.0.0
   helm show chart oci://ghcr.io/mistral-valaise/charts/brain-fitness --version 1.0.0
   ```

4. Expect linux/amd64 and linux/arm64. Pin the index digest and chart commit in the destination GitOps repository. Install once per namespace. The standalone chart uses a private HTTP host and assumes Traefik in kube-system and enforced NetworkPolicies. Configure otlp with the internal HTTP base to enable technical logs, traces and the collector-only Prometheus port 9091. Keep game events disabled. Verify two devices, SSE, resource use and recovery before public use. Add HTTPS at the public gateway. Do not reuse the full OpenShift stack on a small node.
5. On failure stop promotion. Revert the chart and digest together in Git after draining rooms. For a first install remove the application with its managed resources. Never move a released tag. Prepare a patch release and review the workflow tag and artifact names for that version.

### AC-BF-09 · One producer per commit

Use a PR for branch CI. On a working branch run npm test locally. A prepared main commit remains the automatic release path. Manual tags wait up to fourteen minutes for the matching main run and reuse its digest. A missing or failed producer stops the tag. Repair main before retrying. Never reassign a published version to a different digest. Use a new version for corrections. Release preparation also refreshes the footer and lock metadata. Verify with `node scripts/release-prepare.mjs --check`.

## Authenticated drain control

Drain control is disabled by default. Metrics on port 9091 remain available when telemetry is enabled. To enable the standalone Helm PreSync gate, provision an existing namespace Secret with key `token` (generate a unique random token with at least 32 URL-safe characters; never commit it), then set `drainGate.enabled=true` and `drainGate.existingSecret` to that Secret name. The gate and app reference the same Secret; do not put the value in Helm values or logs. The observed legacy chart retains metrics but disables drain control by default. For local testing, explicitly set `DRAIN_CONTROL=on` and `DRAIN_TOKEN`, use the Authorization: Bearer header and bind the published port to loopback. Missing/malformed credentials fail closed. Keep port 9091 private, restrict network ingress, and use transport protection where interception is possible.

For upgrades from pre-authenticated versions, provision the Secret before PreSync. The new hook sends credentials and the old endpoint ignores them; the first transition to a disabled gate or a newly enabled gate with no reachable prior endpoint requires a planned idle window. Verify no active rooms before replacing the pod. For token rotation, coordinate app restart and the hook in an idle window; mismatched credentials intentionally stop PreSync. Roll back chart and digest together, only after an idle-window check. Do not remove the Secret before the rollback completes.
