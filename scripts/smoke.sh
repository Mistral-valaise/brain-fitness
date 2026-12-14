#!/usr/bin/env bash
set -euo pipefail
docker build -t brain-fitness:check .
id=$(docker run --rm -d --read-only --cap-drop ALL -p 127.0.0.1:18080:8080 brain-fitness:check)
trap 'docker stop "$id" >/dev/null' EXIT
curl -fsS --retry 12 --retry-delay 1 --retry-all-errors --max-time 3 http://127.0.0.1:18080/healthz
html=$(curl -fsS http://127.0.0.1:18080/)
grep -q bf-rooms <<<"$html"
