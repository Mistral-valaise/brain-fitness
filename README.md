<div align="center">

<a href="docs/media/brain-fitness-promo.mp4"><img src="docs/media/hero-banner.jpg" alt="Brain Fitness — Open Source Cognitive Training, Live Multiplayer Rooms & OpenTelemetry" width="840"></a>

# Brain Fitness

[**Play Live Demo (brainfitness.mistraln.de)**](https://brainfitness.mistraln.de) · [Watch the 45s Live Demo & Architecture Video (with sound)](docs/media/brain-fitness-promo.mp4) · [English Captions (VTT)](docs/media/brain-fitness-promo.vtt) · [Credits](docs/media/CREDITS.md) · [HyperFrames Source](scripts/promo/hyperframes/)

[Standalone container and Helm release guide](docs/release.md) · [OpenShift observability](deploy/OBSERVABILITY.md)

</div>

Open-source cognitive training — play solo across **15 activities** or invite **2–8 players** into a live **multi-game training room**. Available in German, English, French and Spanish. Anonymous-first, no account required, ad-free, MIT licensed. Scores describe game performance only.

Created by [Mistral N](https://mistraln.de/).

[Training rooms](#training-rooms-20) · [Exercises](#exercises--cognitive-domains) · [Run locally](#run-locally) · [OpenShift & Observability](#openshift-with-observability) · [Security](SECURITY.md) · [Spec 006](docs/specs/006-multi-game-rooms.md)

---

## What’s new in v0.6.0

- **5 new evidence-based & Skillz-inspired exercises** (all playable solo with levels 1–10 and in multiplayer rooms):
  1. **Schulte Grid** (`Schulte-Tabelle`) — rapid sequential visual scanning (`1 → N`, descending on higher levels)
  2. **Spatial Trail** (`Pfad-Gedächtnis` / Corsi Block) — working memory path replay (forward & reverse from level 6+)
  3. **Color Shade** (`Farbnuance`) — subtle hue/luminance discrimination with optional accessible Pattern Assist
  4. **Reflex Go/No-Go** (`Reaktions-Blitz`) — reaction speed and impulse inhibition
  5. **Memory Pairs** (`Symbol-Paare`) — crisp SVG icon-pair memory matching
- **Training Rooms 2.0 (Kritzel-Style)**:
  - **Custom SVG Avatar Builder** (12 colors × 8 eyes × 8 mouths × 8 accessories + dice randomizer), saved locally
  - **Short 6-character Room Code** (`VAJV9H`), direct code join, invite link and **100% local SVG QR code**
  - **Multi-Game Session Playlists**: select **1 to 6 games** from all 12 disciplines (plus Quick Mix, Brain Mix, Focus Sprint presets), difficulty, questions per game, scoring mode (`Points + Speed` or `Classic`), spectator toggle, room lock, optional password and host kick
  - **Realtime SSE over `POST /room/stream`** (zero tokens in URLs!) with automatic polling fallback and **90s reload reconnect**
  - **Animated Top-3 Winner Podium** with confetti and per-game session breakdown table
- **Security & Observability 2.0**:
  - Per-IP sliding-window rate limiting (`429 Retry-After`), strict CSP & HTTP security headers, timing-safe room password hashing
  - Privacy-safe Room Prometheus metrics (`OPS-03`), Node RSS/heap gauges, 3rd 28-day SLO (`rooms ≥ 99.0%`), `BrainFitnessHighMemory` alert, and a 4th Grafana dashboard (`Brain Fitness · Rooms & Runtime`)
  - Clean `RoomStore` storage abstraction (`deploy/obs/store.mjs`) — anonymous-first today without DB overhead, ready for optional Redis/PostgreSQL persistence later
- **Open-Source Attribution & MIT License**: Kritzel-style footer (`Open Source · Quellcode auf GitHub · Version 0.6.0 · Erstellt von Mistral N`) and [LICENSE](LICENSE).

---

## Exercises & Cognitive Domains

All 12 competitive disciplines feature adaptive difficulty (levels 1–10), 1–5★ solo star ratings, a 4-domain local training profile, and localized contextual Help:

| Domain | Disciplines |
|---|---|
| **Memory** (`Gedächtnis`) | Pattern Recall, N-Back, **Spatial Trail (Corsi)**, **Memory Pairs** |
| **Focus & Speed** (`Fokus & Tempo`) | Odd One Out (Arrows), Color Focus (Stroop), **Schulte Grid** |
| **Logic & Math** (`Logik & Rechnen`) | Mental Math, Sequences, Missing Number |
| **Perception & Reflex** (`Wahrnehmung & Reflex`) | **Color Shade**, **Reflex Go/No-Go** |
| **Free Play & Break** (Solo) | Orbit Merge (2048-style), Sudoku (9×9), Guided Breathing (4-7-8 / Box / Custom) |

---

## Training Rooms 2.0

The optional drain gate is disabled by default and requires an operator-provided token. See [secure rollout setup](docs/release.md#authenticated-drain-control).

With Node.js 24 installed:

```sh
npm ci
npm run rooms
```

Open [http://localhost:8080](http://localhost:8080) in two browser windows:

1. Click **Open training room**, customize your SVG avatar & nickname, and click **Create room**.
2. Choose **1–6 games** in the lobby playlist (or pick a preset), adjust difficulty, questions/game, scoring, room lock or optional password.
3. Share the **6-character code**, copy the link, or scan the **local QR code**. Guests join in their own language (`de/en/fr/es`) as players or spectators.
4. Play through every session in the playlist with live SSE updates and celebrate the overall winner on the **Top-3 Podium** with a per-game breakdown!

See [Spec 006](docs/specs/006-multi-game-rooms.md) and [SECURITY.md](SECURITY.md).

---

## Run locally

### Live rooms + Solo (Node 24)
```sh
npm ci
npm test
npm run rooms
```

### Static solo-only build (zero telemetry)
```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

---

## OpenShift with Observability

Deploy the full 6-pod observed stack (`bf-web`, OTel Collector, Prometheus, Loki, Tempo, Grafana with **4 dashboards** and **3 28-day SLOs**):

```bash
export PROJECT="$(oc project -q)"
npm ci
bash deploy/observed.sh render > /tmp/brain-fitness.yaml
OFFLINE=true bash deploy/observed.sh apply
oc -n "$PROJECT" get pods,route
```

Static solo-only OpenShift deploy:
```bash
PROJECT=my-name-dev npm run deploy
```

See [deploy/OBSERVABILITY.md](deploy/OBSERVABILITY.md) for Grafana login, dashboards (`Service`, `Opt-in events`, `SLOs`, `Rooms & Runtime`), persistent Prometheus metrics, and rollback instructions.

---

## Testing & Contributing

```sh
npm test                       # Build + 27 Node unit & room engine tests
python3 tests/telemetry.py     # OTLP privacy isolation, CSP, room metrics & 429 rate-limit
bash deploy/observed.sh render > /tmp/bf.yaml
python3 tests/manifests.py < /tmp/bf.yaml
python3 tests/slo.py < /tmp/bf.yaml
```

For browser E2E tests (Playwright + Chromium):
```sh
GAME_EVENTS=true WEB_ROOT=dist OTLP=http://127.0.0.1:4318 node deploy/obs/server.mjs &
python3 tests/signals.py
python3 tests/rooms.py
python3 tests/browser.py
```

## License

[MIT](LICENSE) © 2026 [Mistral N](https://mistraln.de/).
