#!/usr/bin/env bash
set -euo pipefail
: "${PROJECT:?Set PROJECT to your OpenShift Sandbox namespace}"
oc_project() { oc -n "$PROJECT" "$@"; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
assets=()
while IFS= read -r item; do
  assets+=("$item")
done < <(node -e 'console.log(JSON.parse(require("fs").readFileSync("deploy/assets.json","utf8")).join("\n"))')
cp deploy/sandbox.yaml "$work/"
for f in "${assets[@]}"; do
  cp "dist/$f" "$work/"
done
files_yaml=$(printf '"%s", ' "${assets[@]}")
files_yaml="[${files_yaml%, }]"
cat > "$work/kustomization.yaml" <<CONFIG
resources: [sandbox.yaml]
configMapGenerator:
  - name: brain-fitness-web
    files: $files_yaml
CONFIG
oc_project apply -k "$work"
oc_project rollout status deployment/brain-fitness --timeout=180s
url="https://$(oc_project get route brain-fitness -o jsonpath='{.spec.host}')"
curl --fail --silent --show-error --retry 5 --retry-all-errors "$url/" | grep -q '<title>Brain Fitness</title>'
echo "$url"
