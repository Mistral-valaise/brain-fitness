#!/usr/bin/env bash
set -euo pipefail
chart=deploy/helm/brain-fitness
helm lint "$chart"
if helm template game "$chart" --set drainGate.enabled=true >/dev/null 2>&1; then exit 1; fi
if helm template game "$chart" --set requireDigest=true >/dev/null 2>&1; then exit 1; fi
digest="ghcr.io/mistral-valaise/brain-fitness@sha256:$(printf 'a%.0s' {1..64})"
rendered=$(helm template game "$chart" --set requireDigest=true \
  --set "image=$digest" \
  --set otlp=http://otel.monitoring.svc:4318 \
  --set drainGate.enabled=true --set drainGate.existingSecret=drain-fixture)
echo "$rendered" | grep -q 'port: 9091'
echo "$rendered" | grep -q 'argocd.argoproj.io/hook: PreSync'
echo "$rendered" | grep -q 'backoffLimit: 0'
echo "$rendered" | grep -q 'restartPolicy: Never'
echo "$rendered" | grep -q 'DRAIN_MIN_MARGIN_SEC'
test "$(grep -c 'name: "drain-fixture"' <<<"$rendered")" = 2
echo "$rendered" | grep -q 'safeToRollout === true'
echo "$rendered" | grep -q 'activeRooms === 0'
echo "$rendered" | grep -q 'lockExpiresAt'
echo "$rendered" | grep -q 'readOnlyRootFilesystem: true'
echo "$rendered" | grep -q 'replicas: 1'

# OpenShift compatibility check: no fixed runAsUser/runAsGroup when openShift=true
oc_rendered=$(helm template game "$chart" --set requireDigest=true \
  --set "image=$digest" \
  --set openShift=true \
  --set drainGate.enabled=true --set drainGate.existingSecret=drain-fixture)
if echo "$oc_rendered" | grep -Eq 'runAsUser:|runAsGroup:'; then
  echo "ERROR: OpenShift mode must not hardcode runAsUser or runAsGroup" >&2
  exit 1
fi
