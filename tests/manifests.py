"""Check rendered sandbox invariants. Input is helm template YAML."""
import json
import sys
import yaml

docs = [d for d in yaml.safe_load_all(sys.stdin) if d]
configs = {d["metadata"]["name"]: d["data"] for d in docs if d["kind"] == "ConfigMap"}
assert not {d["kind"] for d in docs} & {"ClusterRole", "ClusterRoleBinding", "CustomResourceDefinition", "PersistentVolumeClaim", "Ingress"}
routes = {d["spec"]["to"]["name"]: d["spec"] for d in docs if d["kind"] == "Route"}
assert set(routes) == {"bf-web", "bf-grafana"}
assert routes["bf-grafana"]["tls"] == {"termination": "edge", "insecureEdgeTerminationPolicy": "Redirect"}
assert all(d["spec"].get("type", "ClusterIP") == "ClusterIP" for d in docs if d["kind"] == "Service")
pods = [d["spec"]["template"]["spec"] for d in docs if d["kind"] in ("StatefulSet", "Deployment")]
assert len(pods) == 6
for pod in pods:
    assert pod["automountServiceAccountToken"] is False
    for context in [pod["securityContext"]] + [c["securityContext"] for c in pod["containers"]]:
        assert not context.keys() & {"runAsUser", "runAsGroup", "fsGroup"}
    for c in pod["containers"]:
        assert c["securityContext"]["allowPrivilegeEscalation"] is False
        assert "ALL" in c["securityContext"]["capabilities"]["drop"]
web = next(d["spec"] for d in docs if d["kind"] == "Deployment" and d["metadata"]["name"] == "bf-web")
assert web["replicas"] == 1 and web["strategy"]["type"] == "Recreate"
required_assets = {
    "index.html", "server.mjs", "rooms.mjs", "store.mjs", "ratelimit.mjs",
    "assets.json", "room.js", "avatar.js", "qr.js", "podium.js", "footer.js",
    "games-extra.js", "profile.js", "dom.js", "guide.js", "breath.js",
    "app.js", "signals.js", "progress.js",
}
assert required_assets <= configs["bf-assets"].keys()
assets_bytes = sum(len(v.encode("utf-8")) for v in configs["bf-assets"].values())
assert assets_bytes < 900_000, f"bf-assets ConfigMap too close to 1 MiB limit: {assets_bytes} bytes"
assert {json.loads(v)["uid"] for v in configs["bf-dashboards"].values()} == {
    "bf-service", "bf-sessions", "bf-slo", "bf-rooms"
}
assert set(yaml.safe_load(configs["bf-collector"]["relay"])["service"]["pipelines"]) == {"metrics", "logs", "traces"}
prom = yaml.safe_load(configs["bf-prometheus-server"]["prometheus.yml"])
assert [j["job_name"] for j in prom["scrape_configs"]] == ["bf-collector"]
assert not prom.get("remote_write")
assert prom["scrape_configs"][0]["static_configs"][0]["targets"] == ["bf-collector:8889"]
sources = [
    ds for content in configs["bf-grafana"].values()
    if "datasources:" in content
    for ds in yaml.safe_load(content)["datasources"]
]
assert sorted(ds["type"] for ds in sources) == ["loki", "prometheus", "tempo"]
assert [(ds["uid"], ds["url"]) for ds in sources if ds.get("isDefault")] == [
    ("prometheus", "http://bf-prometheus-server:9090")
]
ds = {d["uid"]: d["jsonData"] for d in sources}
assert ds["tempo"]["serviceMap"]["datasourceUid"] == "prometheus"
assert ds["tempo"]["tracesToLogsV2"]["datasourceUid"] == "loki"
assert ds["loki"]["derivedFields"][0]["datasourceUid"] == "tempo"
tempo = yaml.safe_load(configs["tempo"]["tempo.yaml"])
assert set(tempo["overrides"]["defaults"]["metrics_generator"]["processors"]) == {"service-graphs", "span-metrics"}
assert tempo["metrics_generator"]["storage"]["remote_write"][0]["send_exemplars"]
print(f"Sandbox invariants passed (bf-assets = {assets_bytes // 1024} KiB, 4 dashboards)")
