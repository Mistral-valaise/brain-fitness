"""Pipe helm template output here with PyYAML and promtool installed."""
import pathlib
import subprocess
import sys
import tempfile
import yaml

config = next(doc["data"] for doc in yaml.safe_load_all(sys.stdin)
              if doc and doc["kind"] == "ConfigMap" and doc["metadata"]["name"] == "bf-prometheus-server")
with tempfile.TemporaryDirectory() as work:
    path = pathlib.Path(work)
    for name in ("recording_rules.yml", "alerting_rules.yml"):
        (path / name).write_text(config[name])
    (path / "slo.yml").write_text(pathlib.Path(__file__).with_suffix(".yml").read_text())
    subprocess.run(["promtool", "test", "rules", "slo.yml"], cwd=work, check=True)
