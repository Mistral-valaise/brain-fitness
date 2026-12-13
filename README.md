# Brain Fitness

Train solo or invite 2–8 players to a live challenge. Use German, English, French or Spanish on each device. No account required. The default static deployment sends no telemetry. Scores describe game performance only.

<p align="center">
  <img src="docs/home.png" width="31%" alt="Mobile training overview and level selectors">
  <img src="docs/breathe.png" width="31%" alt="Guided breathing timer">
  <img src="docs/room.png" width="31%" alt="Two people playing mental math with live standings">
</p>

[Desktop](docs/desktop.jpg) · [N-back example](docs/help.png) · [Orbit Merge](docs/orbit.png) · [Training rooms](#training-rooms) · [Run locally](#run-locally) · [OpenShift](#openshift-with-observability) · [SLO guide](deploy/OBSERVABILITY.md#28-day-service-objectives)

## Training rooms

With Node.js 24 installed, run the following from the project root.

```sh
npm ci
npm run rooms
```

Open [localhost:8080](http://localhost:8080) in two browser windows to try a challenge. This starts the Node server with telemetry off. For other devices use a reachable HTTPS address such as the [bf-web Route](#openshift-with-observability). A localhost link points back to the device opening it.

1. Choose **Training room**, enter a nickname, pick an avatar and select one exercise. Share the link privately or copy it from the lobby.
2. Guests open the link and join with their own nicknames. The host can start with 2–8 players. A three-second countdown leads into the same tasks for everyone.
3. Score at least four of five in each of three stages to move up. Play at your own pace. The highest passed stage wins, then accuracy, then elapsed time. The host can offer a rematch once everyone finishes.

Play pattern recall, odd one out, mental math, sequences, missing number, N-back or color focus. Orbit Merge and Sudoku remain solo. Breathing stays outside the competition. Room scores are visible to participants and separate from private practice records.

**Room lifetime** is one hour at most. Keep the tab open. Leaving removes you from the standings. Reloading loses your seat until the 90-second presence timeout. A server restart clears every room. See the [rules and protocol](docs/specs/005-training-rooms.md) and [privacy notes](SECURITY.md).

## Try a short session

Tap the flower or Brain Fitness at the top left to go Home. Open **Help** on any activity for rules in your language. The solo clock counts up without a deadline. Sudoku and Orbit Merge track time for the current visit to a board.

- **Breathe** starts with a 4-second inhale, 7-second hold and 8-second exhale. Choose box breathing or adjust all four phases and the cycle count. Zero skips a hold. Enable sound to hear soft air while inhaling and exhaling and a steady tone during holds. Dim the page with one tap. The app requests a screen wake lock where available and pauses when you switch tabs.
- **N-back** asks whether the current letter matches the letter one, two or three turns ago. Memorize the opening letters and answer ten comparisons. With A → B → A the last A matches at 2-back and differs at 1-back.
- **Color focus** asks you to identify ink color while ignoring the printed word. Three levels increase the number of colors and conflicting words. N-back and color focus keep your personal best per level on this device.
- **Daily workout** combines memory, focus and mental math. Adjust the level inside each exercise card, or let your results set the next level.

## Run locally

For a static, solo-only build use Node.js 24 and Python 3. For live rooms use the [Node command above](#training-rooms).

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://localhost:8080. Memorize marked tiles in any order, spot the different arrow and solve arithmetic prompts. Each of the five core exercises has five challenges. Four or five correct answers raise its level, three maintain it, fewer lower it. Levels range from 1 to 10. Completed exercises count immediately. Finishing all three in one daily session records a workout using the device's local day.

Language, levels and totals live in localStorage under brain-fitness-v1. Clearing site data resets them. No cross-device sync.

## OpenShift Developer Sandbox

Log in with oc and verify your namespace with oc project. Run from the repository root after npm ci with a current oc client, bash and curl.

```sh
PROJECT=my-name-dev npm run deploy
```

This static option provides solo play only. The script tests and builds locally, applies a content-hashed ConfigMap, one unprivileged NGINX pod, Service and edge TLS Route, waits for rollout and checks the public page. No cluster credentials in GitHub. Requires Docker Hub access and permission to create the listed resources. This is a disposable demo. Keep the static bundle below the 1 MiB ConfigMap limit. For production use a digest-pinned image with bundled assets.

Roll back a subsequent deployment with `oc -n my-name-dev rollout undo deployment/brain-fitness` and check rollout status. Keep previous ConfigMaps for rollback. To remove the demo run `oc -n my-name-dev delete -f deploy/sandbox.yaml`, then list and remove the corresponding brain-fitness-web-* ConfigMaps.

## Challenge mode

Choose level 1–10 inside each training card. Start at 8 for a harder workout. The first three settings also apply to the daily round. Each completed set still adapts the selected level.

- Pattern recall reaches 12 marked cells on a 6×6 board.
- Focus switches to finding a specified arrow among mixed directions at level 7.
- Mental math adds multiplication with addition from level 6.
- Sequences progresses from fixed steps to increasing and alternating differences.
- Missing number progresses to equations with parentheses and multiplication.

The last two are standalone exercises. Sudoku and Orbit Merge retain their three difficulty settings.

## OpenShift with observability

Choose this option for **live rooms on OpenShift** and the six-pod deployment with OpenTelemetry Collector, Prometheus Community, Loki, Tempo and Grafana. It uses a separate bf-web Route and can coexist with the static deployment. Open the new URL printed by the script. The old Route continues serving the static version.

Requires Node 24, Helm 3 or 4, oc login, bash, curl and OpenSSL. Run from the repository root in the intended project. Budget 825m CPU and 1216 MiB RAM in requests plus rollout headroom.

```bash
export PROJECT="$(oc project -q)"
oc whoami --show-server
oc -n "$PROJECT" describe quota
oc -n "$PROJECT" describe limitrange
npm ci &&
  bash deploy/observed.sh render > /tmp/brain-fitness.yaml &&
  OFFLINE=true bash deploy/observed.sh apply
oc -n "$PROJECT" get pods,route
oc -n "$PROJECT" get route bf-grafana
```

The web deployment uses one replica with Recreate. Plan a short interruption and loss of all rooms when upgrading. Verify the [room smoke checks](deploy/OBSERVABILITY.md#training-room-operations) before inviting players.

Open the printed Grafana HTTPS URL and follow the [Grafana login, verification and rollback guide](deploy/OBSERVABILITY.md#access-and-verification). Look for the Service, SLOs and Opt-in events dashboards. Storage is ephemeral.

If the script says it requires Helm 3, update your checkout. The wrapper now passes explicit security overrides for OpenShift on Helm 4.3.1. OFFLINE only reuses downloaded charts. Run the render step online first. To deploy directly with downloads enabled, run `PROJECT="$(oc project -q)" bash deploy/observed.sh apply`.

## Contributing

Start with [AGENTS.md](AGENTS.md). Follow the [product requirements](docs/PRD.md), [task ledger](docs/specs/TASKS.md), [architecture](docs/ARCHITECTURE.md), [patterns](docs/PATTERNS.md) and [security model](SECURITY.md). License selection is pending.

Run `npm test` and `python3 tests/telemetry.py`. For browser checks install Playwright as in [CI](.github/workflows/ci.yml). Start `GAME_EVENTS=true WEB_ROOT=dist OTLP=http://127.0.0.1:4318 node deploy/obs/server.mjs` instead of the local room command, then run the following in a second terminal.

```sh
python3 tests/rooms.py
python3 tests/signals.py
python3 tests/browser.py
```

The tests use disposable aliases and a local server. A collector is optional for browser checks. CI also validates rendered OpenShift resources under Helm 3 and 4.

## Free play

The daily workout stays at 15 prompts. Open Free play to choose a game. Each game and level resumes independently on this browser. The header switches theme and optional sound. Motion follows the browser's reduced-motion preference.

- **Orbit Merge** — swipe, use arrow keys or tap the arrows. Equal tiles combine once per move. Each valid swipe automatically places the next tile. A blocked move leaves the board unchanged. Reach 512, 1024 or 2048 on the 4×4 board.
- **Sudoku** — five 9×9 puzzles per level, cycling after the fifth. Select an editable square, then use the keypad or number keys. Notes toggle candidates in empty cells. Hint fills the current square. Incorrect entries are underlined. Use Backspace or ⌫ to clear.

The offline generator (Python 3.10+, scripts/generate.py) classifies puzzles by the solver needed. Easy uses naked singles, medium additionally requires hidden singles, hard needs search beyond these two techniques. These are implementation-specific ratings. The test suite independently checks uniqueness.

With the local server running, install Python Playwright and its Chromium browser, then run `python3 tests/browser.py` for the four-language mobile and desktop smoke tests.

## Progress and observability

The last seven local calendar days, current streak, longest streak and best daily score out of 15 stay on the device. Repeats improve the score without increasing the streak. Yesterday's streak remains active until the end of today. Older saves only have the last completion date, so historical records cannot be reconstructed.

The original static demo stays telemetry-free. The [observed OpenShift profile](deploy/OBSERVABILITY.md) adds a Node gateway, OpenTelemetry Collector, Prometheus, Loki, Tempo, Grafana and three provisioned dashboards. The prometheus-community/prometheus Helm chart provides the only metrics backend.
