#!/usr/bin/env bash
set -euo pipefail

IMAGE_REF="${IMAGE_REF:-}"
if [ -z "$IMAGE_REF" ]; then
  docker build -t brain-fitness:check .
  IMAGE_REF="brain-fitness:check"
fi

drain_token="fixture-drain-token-not-a-real-secret-0001"
id=$(docker run --rm -d \
  --read-only \
  -e DRAIN_CONTROL=on -e DRAIN_TOKEN="$drain_token" \
  --cap-drop ALL \
  --security-opt=no-new-privileges \
  -p 127.0.0.1:18080:8080 \
  -p 127.0.0.1:19091:9091 \
  "$IMAGE_REF")
trap 'docker stop "$id" >/dev/null 2>&1 || true' EXIT

# 1. Public health and app shell
curl -fsS --retry 12 --retry-delay 1 --retry-all-errors --max-time 3 http://127.0.0.1:18080/healthz | grep -qx ok
html=$(curl -fsS http://127.0.0.1:18080/)
grep -q bf-rooms <<<"$html"

# 2. AC-BF-08: Public port must hide internal drain endpoints (404)
for p in /internal/drain /internal/drain/lock /internal/drain/unlock; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:18080${p}")
  test "$code" = "404"
done

# 3. AC-BF-08: Internal drain lock -> create returns 503 {"error":"draining"} + Retry-After: 30 + zero PII
initial=$(curl -fsS -H "Authorization: Bearer $drain_token" http://127.0.0.1:19091/internal/drain)
grep -q '"draining":false' <<<"$initial"

locked=$(curl -fsS -X POST -H "Authorization: Bearer $drain_token" -H 'Content-Type: application/json' \
  -d '{"ttlMs":60000,"reason":"smoke"}' \
  http://127.0.0.1:19091/internal/drain/lock)
grep -q '"draining":true' <<<"$locked"
grep -q '"activeRooms":0' <<<"$locked"
grep -q '"safeToRollout":true' <<<"$locked"

hdr_file=$(mktemp)
body_file=$(mktemp)
trap 'rm -f "$hdr_file" "$body_file"; docker stop "$id" >/dev/null 2>&1 || true' EXIT

blocked_code=$(curl -s -D "$hdr_file" -o "$body_file" -w '%{http_code}' \
  -X POST -H 'Content-Type: application/json' \
  -d '{"action":"create","name":"SmokeSentinelPii","avatar":0}' \
  http://127.0.0.1:18080/room)
test "$blocked_code" = "503"
grep -qi '^retry-after:[[:space:]]*30' "$hdr_file"
test "$(cat "$body_file")" = '{"error":"draining"}'
if grep -q 'SmokeSentinelPii' "$body_file"; then
  echo "ERROR: PII leaked in draining response" >&2
  exit 1
fi
status_during=$(curl -fsS -H "Authorization: Bearer $drain_token" http://127.0.0.1:19091/internal/drain)
if grep -q 'SmokeSentinelPii' <<<"$status_during"; then
  echo "ERROR: PII leaked in drain status" >&2
  exit 1
fi

# 4. AC-BF-08: Unlock drain -> create succeeds
unlocked=$(curl -fsS -X POST -H "Authorization: Bearer $drain_token" http://127.0.0.1:19091/internal/drain/unlock)
grep -q '"draining":false' <<<"$unlocked"

ok_code=$(curl -s -o "$body_file" -w '%{http_code}' \
  -X POST -H 'Content-Type: application/json' \
  -d '{"action":"create","name":"SmokeOk","avatar":0}' \
  http://127.0.0.1:18080/room)
test "$ok_code" = "200"
grep -q '"code":"' "$body_file"
grep -q '"token":"' "$body_file"
