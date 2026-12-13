#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
case "$(helm version --template "{{.Version}}")" in
  v3.*) rollback=(--atomic) ;;
  v4.*) rollback=(--rollback-on-failure --wait=legacy) ;;
  *) echo "Use Helm 3 or 4" >&2; exit 2 ;;
esac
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
rm -rf "$chart/assets"
mkdir -p "$chart/assets"
cp deploy/assets.json "$chart/assets/assets.json"
while IFS= read -r f; do
  cp "dist/$f" "$chart/assets/$f"
done < <(node -e 'console.log(JSON.parse(require("fs").readFileSync("deploy/assets.json","utf8")).join("\n"))')
# Override subchart defaults at CLI precedence for OpenShift-assigned IDs.
args=()
for ctx in grafana.securityContext prometheus.server.securityContext loki.loki.podSecurityContext tempo.securityContext; do
  args+=(--set "$ctx.runAsUser=null,$ctx.runAsGroup=null,$ctx.fsGroup=null")
done
if [[ "${PERSIST_METRICS:-false}" == true ]]; then args+=(-f "$chart/persistent.yaml"); fi
if [[ "${GAME_EVENTS:-true}" == false ]]; then args+=(--set gameEvents=false); fi
if [[ -n "${GRAFANA_ROOT_URL:-}" ]]; then args+=(--set-string "grafana.env.GF_SERVER_ROOT_URL=${GRAFANA_ROOT_URL}"); fi
helm lint "$chart" "${args[@]}" >&2
if [[ "$mode" == render ]]; then
  helm template bf "$chart" "${args[@]}"
  exit
fi
: "${PROJECT:?Provide a dedicated OpenShift namespace}"
in_project(){ oc -n "$PROJECT" "$@"; }
in_project get resourcequota
if [[ -z "$(in_project get secret bf-grafana-admin --ignore-not-found -o name)" ]]; then
  admin_pw=$(openssl rand -hex 24 | tr -d '\n')
  secret_key=$(openssl rand -hex 24 | tr -d '\n')
  in_project create secret generic bf-grafana-admin \
    --from-literal=admin-user=admin \
    --from-literal="admin-password=$admin_pw" \
    --from-literal="secret-key=$secret_key" >/dev/null
  unset admin_pw secret_key
elif [[ -z "$(in_project get secret bf-grafana-admin -o jsonpath='{.data.secret-key}' 2>/dev/null || true)" ]]; then
  secret_key_b64=$(openssl rand -hex 24 | tr -d '\n' | openssl base64 -A)
  in_project patch secret bf-grafana-admin --type=merge -p "{\"data\":{\"secret-key\":\"$secret_key_b64\"}}" >/dev/null
  unset secret_key_b64
fi
grafana_host="${GRAFANA_ROOT_URL:-}"
if [[ -z "$grafana_host" ]]; then
  existing_host="$(in_project get route bf-grafana -o jsonpath='{.spec.host}' 2>/dev/null || true)"
  if [[ -n "$existing_host" ]]; then
    args+=(--set-string "grafana.env.GF_SERVER_ROOT_URL=https://${existing_host}/")
  fi
fi
helm upgrade --install bf "$chart" -n "$PROJECT" "${args[@]}" "${rollback[@]}" --timeout 12m
route_host="$(in_project get route bf-grafana -o jsonpath='{.spec.host}')"
if [[ -z "${GRAFANA_ROOT_URL:-}" && -z "${existing_host:-}" && -n "$route_host" ]]; then
  args+=(--set-string "grafana.env.GF_SERVER_ROOT_URL=https://${route_host}/")
  helm upgrade bf "$chart" -n "$PROJECT" "${args[@]}" "${rollback[@]}" --timeout 12m
fi
url="https://$(in_project get route bf-web -o jsonpath='{.spec.host}')"
curl --fail --silent --show-error --retry 5 --retry-all-errors "$url/" | grep -q 'name="bf-signals"'
echo "$url"
echo "Grafana https://${route_host}"
