#!/usr/bin/env bash
set -euo pipefail
chart=deploy/helm/brain-fitness
helm lint "$chart"
if helm template game "$chart" --set requireDigest=true >/dev/null 2>&1; then exit 1; fi
helm template game "$chart" --set requireDigest=true \
  --set image=ghcr.io/mistral-valaise/brain-fitness@sha256:$(printf 'a%.0s' {1..64}) \
  --set otlp=http://otel.monitoring.svc:4318 | grep 'port: 9091'
