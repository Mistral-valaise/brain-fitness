#!/usr/bin/env bash
set -euo pipefail
: "${PROJECT:?Set PROJECT to your OpenShift Sandbox namespace}"
oc_project() { oc -n "$PROJECT" "$@"; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp deploy/sandbox.yaml dist/{index.html,style.css,game.js,app.js,lang.js,studio.js,puzzles.js,progress.js,signals.js,icons.js,lab.js,guide.js,breath.js,room.js} "$work/"
cat > "$work/kustomization.yaml" <<'CONFIG'
resources: [sandbox.yaml]
configMapGenerator:
  - name: brain-fitness-web
    files: [index.html, style.css, game.js, app.js, lang.js, studio.js, puzzles.js, progress.js, signals.js, icons.js, lab.js, guide.js, breath.js, room.js]
CONFIG
oc_project apply -k "$work"
oc_project rollout status deployment/brain-fitness --timeout=180s
url="https://$(oc_project get route brain-fitness -o jsonpath='{.spec.host}')"
curl --fail --silent --show-error --retry 5 --retry-all-errors "$url/" | grep -q '<title>Brain Fitness</title>'
echo "$url"
