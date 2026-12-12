# Observed OpenShift demo

Use a dedicated sandbox project. The observed release has its own Route and origin, so the static demo's browser data does not move automatically. The name **bf** is fixed for service discovery. Check for existing resources first, especially the upstream ConfigMaps named loki and tempo.

## Install

Requires Node 24, Helm 3 (tested with 3.18.6), OpenSSL, curl, bash and oc. From the repository root, after oc login:

```bash
npm ci
bash deploy/observed.sh render > /tmp/brain-fitness.yaml
export PROJECT="$(oc project -q)"
oc whoami --show-server
oc -n "$PROJECT" describe quota
oc -n "$PROJECT" get limitrange
OFFLINE=true bash deploy/observed.sh apply
```

The render step downloads exact versions from Chart.lock using temporary Helm repository settings. OFFLINE reuses the downloaded subcharts. Rebuild after changing Chart.lock. Always run the wrapper to stage the compiled app. Apply uses an atomic Helm upgrade and then checks the public page. A failed post-install curl does not trigger automatic rollback. This profile needs access to pull images from Docker Hub and Quay.

| Resource | Steady-state requests | Limits |
|---|---:|---:|
| CPU | 825m | 2750m |
| RAM | 1216 MiB | 2496 MiB |

Allow extra capacity for rolling updates. These are configuration totals for six pods, not measured usage. There are no PVCs, cluster roles or operators. Expect telemetry loss on pod replacement. Local storage is disposable and configured for about 24 hours of retention. Loki uses a single-process ring. Do not scale this configuration horizontally. Keep web assets below the ConfigMap limit. For production pin every image by digest, add authenticated ingress controls, durable storage and load tests.

## Access and verification

Only the web app gets an edge TLS Route. A NetworkPolicy restricts other ports to the release's pods where enforced. Check existing additive policies. The admin Secret is created once and stays outside Helm. Retrieve its password in a private terminal and sign in as admin at http://localhost:3000.

```bash
oc -n "$PROJECT" get secret bf-grafana-admin -o jsonpath='{.data.admin-password}' | openssl base64 -d -A
oc -n "$PROJECT" port-forward svc/bf-grafana 3000:3000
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

## Optional Mimir

MIMIR=true adds a second Grafana datasource and a filtered Prometheus remote write for bf_ series. It assumes a separately operated gateway in monitoring with tenant brain-fitness. Adjust both endpoints and tenant in obs/mimir.yaml for your own installation. The example uses cluster-internal HTTP on a trusted network. Tenant headers do not authenticate clients. Use authenticated TLS for external installations.

The separate Grafana mimir-distributed chart can be rendered for capacity planning with the following command. The default distributed installation is not sized for the Developer Sandbox.

```bash
helm template metrics mimir-distributed --repo https://grafana.github.io/helm-charts --version 6.2.3 -n monitoring > /tmp/mimir.yaml
MIMIR=true bash deploy/observed.sh render > /tmp/brain-fitness-mimir.yaml
MIMIR=true OFFLINE=true bash deploy/observed.sh apply
```

Before enabling this profile verify gateway connectivity, storage and tenant access. Check bf_ready_seconds_count from Mimir in Explore. Reapply without MIMIR to disable forwarding.

## Rollback and cleanup

Use `helm history bf -n "$PROJECT"`, then `helm rollback bf REVISION -n "$PROJECT" --wait` and repeat smoke checks. Remove the observed release with `helm uninstall bf -n "$PROJECT"`. The separately managed bf-grafana-admin Secret remains. Delete it only when no longer needed. Removing the observed release does not uninstall a separate Mimir stack or the static demo.
