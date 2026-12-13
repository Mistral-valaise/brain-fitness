# Observed OpenShift demo

Use a dedicated sandbox project. The observed release has its own Route and origin, so the static demo's browser data does not move automatically. The name **bf** is fixed for service discovery. Check for existing resources first, especially the upstream ConfigMaps named loki and tempo.

## Install

Requires Node 24, Helm 3 or 4 (tested with 3.18.6 and 4.3.1), OpenSSL, curl, bash and oc. From the repository root, after oc login:

```bash
npm ci
bash deploy/observed.sh render > /tmp/brain-fitness.yaml
export PROJECT="$(oc project -q)"
oc whoami --show-server
oc -n "$PROJECT" describe quota
oc -n "$PROJECT" get limitrange
OFFLINE=true bash deploy/observed.sh apply
```

The render step downloads exact versions from Chart.lock using temporary Helm repository settings. OFFLINE reuses the downloaded subcharts. Rebuild after changing Chart.lock. Always run the wrapper to stage the compiled app. Apply uses a Helm upgrade with rollback on failure and then checks the public page. A failed post-install curl does not trigger automatic rollback. This profile needs access to pull images from Docker Hub and Quay.

| Resource | Steady-state requests | Limits |
|---|---:|---:|
| CPU | 825m | 2750m |
| RAM | 1216 MiB | 2496 MiB |

Allow extra capacity for rolling updates. These are configuration totals for six pods, not measured usage. By default there are no PVCs, cluster roles or operators. Expect telemetry loss on pod replacement. Loki and Tempo use disposable storage with 24-hour retention. Loki uses a single-process ring. Do not scale this configuration horizontally. Keep web assets below the ConfigMap limit. For production pin every image by digest, add authenticated ingress controls, durable storage and load tests.

## Access and verification

The web app and Grafana get separate public edge TLS Routes. Grafana requires login, uses secure cookies and only permits router ingress and release pods via NetworkPolicy. Keep the generated password private. A NetworkPolicy restricts other ports to the release's pods where enforced. Check existing additive policies. The admin Secret is created once and stays outside Helm. Retrieve its password in a private terminal and sign in as admin at the printed HTTPS Grafana URL.

```bash
oc -n "$PROJECT" get secret bf-grafana-admin -o jsonpath='{.data.admin-password}' | openssl base64 -d -A
echo "https://$(oc -n "$PROJECT" get route bf-grafana -o jsonpath='{.spec.host}')"
```

Open the printed app URL, reload several times and allow two scrape cycles. In **Brain Fitness · Service** check HTTP rates, p95 browser startup, errors, dropped exports, scrape health, logs and traces. Use **Brain Fitness · Opt-in events** for reported game completions. A complete daily round reports three exercises and one daily completion when consent is enabled. Counters are approximate, can be spoofed and do not measure unique players.

| Grafana Explore source | Smoke query |
|---|---|
| Prometheus | `bf_ready_seconds_count{job="brain-fitness"}` |
| Loki | `{service_name="brain-fitness"}` |
| Tempo | `{ resource.service.name = "brain-fitness" }` |

Copy a log's trace_id into Tempo to inspect its matching span. If data is missing check `oc -n "$PROJECT" logs deployment/bf-collector` and pod events. The scrape indicator covers Prometheus to Collector only. Check sample freshness separately.

## Data path

The Node process serves assets on 8080. It accepts a bounded same-origin event vocabulary at /signal and creates OTLP/HTTP JSON spans and logs with random per-request IDs. Ready duration measures navigation until initial app render, capped at 60 s. Span end is server receipt time. No raw browser exception, URL, score, board, IP or account ID is included in application signals. Router access logs are controlled separately by the cluster. The app drops exports on overload or timeout without blocking play. No raw OTLP receiver is public.

Game sharing is unchecked by default. Withdrawal stops future game events in that browser. Set GAME_EVENTS=false during render and apply to remove the control and reject game reports server-side. Technical counters and traces remain enabled in this profile. Use npm run deploy for the static variant.

- Collector scrapes bf-web:9091 and exposes converted metrics at bf-collector:8889 for Prometheus.
- Node sends traces and logs to bf-collector:4318. Collector exports traces to Tempo and logs to Loki's native OTLP endpoint.
- Grafana reads Prometheus, Tempo and Loki through internal Services.

## Metrics storage

The [Prometheus Community chart](https://github.com/prometheus-community/helm-charts/tree/main/charts/prometheus) deploys the only metrics backend. Grafana uses the default datasource `prometheus` at `http://bf-prometheus-server:9090`. Outbound Prometheus remote write is disabled. The internal write receiver accepts Tempo-generated metrics and exemplars. Prometheus stores samples on ephemeral storage for up to 30 days or 1 GB, whichever limit is reached first.

## Rollback and cleanup

Use `helm history bf -n "$PROJECT"`, then `helm rollback bf REVISION -n "$PROJECT" --wait` and repeat smoke checks. Remove the observed release with `helm uninstall bf -n "$PROJECT"`. The separately managed bf-grafana-admin Secret remains. Delete it only when no longer needed. Removing the observed release does not uninstall the static demo.

## Service graph and Drilldown

After upgrading, load bf-web in a fresh tab and refresh it several times over one minute. Use the last 15 minutes in Explore. Select Tempo → Service Graph. The expected edge is brain-fitness-browser → brain-fitness. Old standalone traces cannot populate this edge. The browser sends a W3C traceparent on /signal and reports the measured client duration separately via /client-span. No raw OTLP endpoint is public.

1. In Prometheus check `traces_service_graph_request_total{client="brain-fitness-browser",server="brain-fitness"}`. For an empty graph check Tempo logs for remote write failures and confirm the Prometheus receiver is enabled.
2. In Metrics Drilldown select Prometheus. Inspect `traces_spanmetrics_latency_bucket` with exemplars in Explore to open a trace in Tempo. Ordinary bf_ counters have no exemplars.
3. In Traces Drilldown select Tempo. Open a span and use the logs link for the trace ID or the metrics link for the service rate. Logs Drilldown uses Loki. Expand a record with trace_id and follow TraceID back to Tempo.
4. Plugin installation requires outbound HTTPS to Grafana's plugin catalog and download hosts on startup. Inspect `oc logs deploy/bf-grafana -c grafana` for install errors. If the Route fails, check `oc describe route bf-grafana` and router namespace labels. Grafana remains password protected.
5. **Grafana Assistant (`grafana-assistant-app`) Quick Connect:** `deploy/observed.sh` automatically sets `GF_SERVER_ROOT_URL` to the `bf-grafana` HTTPS Route, sets `GF_PLUGIN_GRAFANA_ASSISTANT_APP_GRAFANA_INTERNAL_URL=http://127.0.0.1:3000`, enables `GF_AUTH_MANAGED_SERVICE_ACCOUNTS_ENABLED=true` / `externalServiceAccounts`, sets `GF_SECURITY_COOKIE_SAMESITE=lax`, persists a stable `GF_SECURITY_SECRET_KEY` in `bf-grafana-admin`, and allocates 768 MiB memory limit so plugin installation does not OOM-restart during Quick Connect. If an older connection attempt shows *"This connection request is no longer active"*, click **Cancel** in Grafana, ensure you are signed into Grafana Cloud in the same browser, and start **Quick connect** again using the newly generated link immediately.

## 28-day service objectives

Open **Brain Fitness · SLOs**. Ratios use the sum of counter increases over the last 28 days, including resets, and show no value for idle windows. The remaining budget is 1 − (1 − observed ratio) / (1 − target). Negative values indicate overspend.

| Objective | Good events | Eligible events |
|---|---|---|
| Web success ≥ 99.5% | HTTP status below 400 | Completed GET and HEAD responses at Node, including 404s, excluding health probes |
| Browser ready ≥ 95% | Initial render reported within 2.5 seconds | Valid browser ready reports |
| Rooms reliability ≥ 99.0% | Non-error room actions (`outcome!="error"`) | All `/room` actions (`create`, `join`, `answer`, `settings`, etc.) |

Prometheus also evaluates `BrainFitnessHighMemory` when Node RSS exceeds 160 MiB (83% of the 192 MiB container limit) for 5 minutes. Open **Brain Fitness · Rooms & Runtime** in Grafana to inspect live active rooms, active participants, open SSE streams, room action latency (p95), rate-limit rejections by scope, and Node.js memory usage. Room endpoints never emit OTLP traces or logs and never expose room codes, player names, passwords, tokens or answers in metrics.

This measures observed responses and startup reports. Requests blocked upstream, a complete outage and browsers that never send a report are blind spots. Use external probing for end-to-end availability. The dashboard estimates data coverage from the 15-second scrape schedule. Treat an incomplete window as provisional. Grafana displays recorded results over the selected time range.

Prometheus evaluates BrainFitnessFastBurn when both 5-minute and 1-hour windows exceed 14× normal consumption for two minutes. BrainFitnessTelemetryMissing catches a missing web counter. Check the Prometheus Alerts page. This sandbox does not send notifications.

The default demo uses ephemeral storage. For a longer observation period, use a project with a default storage class and 10 GiB of free PVC quota. Set `PERSIST_METRICS=true` on **every** render and apply for that installation. This switches Prometheus to a 10 GiB claim with an 8 GB retention cap. A switch of storage does not migrate samples. Plan for data loss when switching back or uninstalling. Size-based eviction may shorten history before 30 days.

Validate both target boundaries and a simulated burn with Prometheus promtool on PATH and PyYAML installed.

```bash
bash deploy/observed.sh render > /tmp/brain-fitness.yaml
python3 tests/slo.py < /tmp/brain-fitness.yaml
```

In Tempo search for `{ resource.service.name = "brain-fitness" && span.http.route = "/signal" }`. HTTP spans include bounded route and method, response status, event kind and app version. Static GETs include body bytes. The ready signal includes browser startup milliseconds. Unknown paths map to unmatched. Trace IDs and span IDs link to Loki. No per-user, answer, breathing configuration or game score labels are recorded.

## Training room operations

The observed web pod serves both solo play and POST /room. Use the bf-web HTTPS Route. The plain NGINX deployment cannot host a room. Setting GAME_EVENTS=false disables optional game reporting and leaves room play available.

Room state belongs to a single Node process. The web Deployment uses Recreate to avoid splitting one room over two live processes. Schedule upgrades and rollbacks between rounds. Both operations interrupt the web route and discard active rooms. A Prometheus PVC only preserves metrics. Before an upgrade tell participants to finish, then refresh browsers after the rollout. Never increase replicas without shared room state.

```bash
oc -n "$PROJECT" rollout status deployment/bf-web
url="https://$(oc -n "$PROJECT" get route bf-web -o jsonpath='{.spec.host}')"
curl -fsS "$url/healthz"
curl -fsS "$url/" | grep 'name="bf-rooms"'
```

1. On two devices use the same Route. Create a room, join via the private invitation, start mental math and compare the first question. Complete a stage on both, inspect standings and leave. Never put an active link in a ticket.
2. If a link opens the solo page, check the origin, the bf-rooms tag and whether the share tool retained the URL fragment. If the room expired, check pod restart counts, age, replica count and deployment history. A hidden tab can miss presence updates.
3. Room POSTs bypass the request instrumentation so private state is excluded from logs and spans. The web SLO and startup dashboard do not establish multiplayer health. Run the two-player smoke check even when Grafana looks healthy. See OPS-03 in the [task ledger](../docs/specs/TASKS.md).
