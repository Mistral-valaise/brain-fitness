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

## Free play

The daily workout stays at 15 prompts. Open Free play to choose a game. Each game and level resumes independently on this browser. The header switches theme and optional sound. Motion follows the browser's reduced-motion preference.

- **Orbit Merge** — swipe, use arrow keys or tap the arrows. Equal tiles combine once per move. Choose an empty cell for the incoming tile. Reach 512, 1024 or 2048 on the 4×4 board.
- **Sudoku** — five 9×9 puzzles per level, cycling after the fifth. Select an editable square, then use the keypad or number keys. Notes toggle candidates in empty cells. Hint fills the current square. Incorrect entries are underlined. Use Backspace or ⌫ to clear.

The offline generator (Python 3.10+, scripts/generate.py) classifies puzzles by the solver needed. Easy uses naked singles, medium additionally requires hidden singles, hard needs search beyond these two techniques. These are implementation-specific ratings. The test suite independently checks uniqueness.

With the local server running, install Python Playwright and its Chromium browser, then run `python3 tests/browser.py` for the four-language mobile and desktop smoke tests.

## Progress and observability (v0.3)

The last seven local calendar days, current streak, longest streak and best daily score out of 15 stay on the device. Repeats improve the score without increasing the streak. Yesterday's streak remains active until the end of today. Older saves only have the last completion date, so historical records cannot be reconstructed.

The original static demo stays telemetry-free. The [observed OpenShift profile](deploy/OBSERVABILITY.md) adds a Node gateway, OpenTelemetry Collector, Prometheus, Loki, Tempo, Grafana and two provisioned dashboards. The prometheus-community/prometheus Helm chart provides the only metrics backend.
