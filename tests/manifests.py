"""Check rendered sandbox invariants. Input is helm template YAML."""
import json
import sys
import yaml

docs = [d for d in yaml.safe_load_all(sys.stdin) if d]
configs = {d["metadata"]["name"]: d["data"] for d in docs if d["kind"] == "ConfigMap"}
assert not {d["kind"] for d in docs} & {"ClusterRole", "ClusterRoleBinding", "CustomResourceDefinition", "PersistentVolumeClaim", "Ingress"}
assert [d["spec"]["to"]["name"] for d in docs if d["kind"] == "Route"] == ["bf-web"]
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
assert {"index.html", "server.mjs", "app.js", "signals.js", "progress.js"} <= configs["bf-assets"].keys()
assert {json.loads(v)["uid"] for v in configs["bf-dashboards"].values()} == {"bf-service", "bf-sessions"}
assert set(yaml.safe_load(configs["bf-collector"]["relay"])["service"]["pipelines"]) == {"metrics", "logs", "traces"}
prom = yaml.safe_load(configs["bf-prometheus-server"]["prometheus.yml"])
assert [j["job_name"] for j in prom["scrape_configs"]] == ["bf-collector"]
assert bool(prom.get("remote_write")) == ("--mimir" in sys.argv)
print("Sandbox invariants passed")
