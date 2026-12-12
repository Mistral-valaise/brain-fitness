#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Helm 4.3.2 restores fixed subchart UIDs despite null overrides.
if [[ "$(helm version --template "{{.Version}}")" != v3.* ]]; then
  echo "This OpenShift profile requires Helm 3 (tested with 3.18.6)." >&2
  exit 2
fi
mode=${1:-render}
[[ "$mode" == render || "$mode" == apply ]] || exit 2
npm test >&2
chart=deploy/obs
if [[ "${OFFLINE:-false}" != true ]]; then
  (
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    export HELM_CONFIG_HOME="$tmp/config" HELM_CACHE_HOME="$tmp/cache"
    helm repo add otel https://open-telemetry.github.io/opentelemetry-helm-charts
    helm repo add prom https://prometheus-community.github.io/helm-charts
    helm repo add grafana-community https://grafana-community.github.io/helm-charts
    helm dependency build --skip-refresh "$chart"
  ) >&2
fi
mkdir -p "$chart/assets"
cp dist/{index.html,style.css,app.js,game.js,studio.js,puzzles.js,lang.js,progress.js,signals.js} "$chart/assets/"
args=()
if [[ "${MIMIR:-false}" == true ]]; then args+=(-f "$chart/mimir.yaml"); fi
if [[ "${GAME_EVENTS:-true}" == false ]]; then args+=(--set gameEvents=false); fi
helm lint "$chart" "${args[@]}" >&2
if [[ "$mode" == render ]]; then
  helm template bf "$chart" "${args[@]}"
  exit
fi
: "${PROJECT:?Provide a dedicated OpenShift namespace}"
in_project(){ oc -n "$PROJECT" "$@"; }
in_project get resourcequota
if [[ -z "$(in_project get secret bf-grafana-admin --ignore-not-found -o name)" ]]; then
  openssl rand -hex 24 | tr -d '\n' | in_project create secret generic bf-grafana-admin --from-literal=admin-user=admin --from-file=admin-password=/dev/stdin
fi
helm upgrade --install bf "$chart" -n "$PROJECT" "${args[@]}" --atomic --timeout 12m
url="https://$(in_project get route bf-web -o jsonpath='{.spec.host}')"
curl --fail --silent --show-error --retry 5 --retry-all-errors "$url/" | grep -q 'name="bf-signals"'
echo "$url"
