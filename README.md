# Brain Fitness

A mobile-first daily workout in German, English, French and Spanish. No account, analytics, backend or external fonts. Scores describe game performance only.

## Run locally

Use Node.js 24 and Python 3.

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://localhost:8080. Memorize marked tiles in any order, spot the different arrow and solve arithmetic prompts. Each exercise has five challenges. Four or five correct answers raise its level, three maintain it, fewer lower it. Levels range from 1 to 5. Completed exercises count immediately. Finishing all three in one daily session records a workout using the device's local day.

Language, levels and totals live in localStorage under brain-fitness-v1. Clearing site data resets them. No cross-device sync.

## OpenShift Developer Sandbox

Log in with oc and verify your namespace with oc project. Run from the repository root after npm ci with a current oc client, bash and curl.

```sh
PROJECT=my-name-dev npm run deploy
```

The script tests and builds locally, applies a content-hashed ConfigMap, one unprivileged NGINX pod, Service and edge TLS Route, waits for rollout and checks the public page. No cluster credentials in GitHub. Requires Docker Hub access and permission to create the listed resources. This is a disposable demo. Keep the static bundle below the 1 MiB ConfigMap limit. For production use a digest-pinned image with bundled assets.

Roll back a subsequent deployment with `oc -n my-name-dev rollout undo deployment/brain-fitness` and check rollout status. Keep previous ConfigMaps for rollback. To remove the demo run `oc -n my-name-dev delete -f deploy/sandbox.yaml`, then list and remove the corresponding brain-fitness-web-* ConfigMaps.

## Contributing

Game rules live in src/game.ts, browser state in src/app.ts and translations in src/lang.ts. Run npm test before opening a PR. Verify all four languages at mobile and desktop widths. License selection pending.
