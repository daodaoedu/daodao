"""Exercise the sync step itself, including its per-repository event selection."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ROOT / ".github/workflows"
GATE = ".github/workflows/pr-evidence-gate.yml"


class EvidenceSync(unittest.TestCase):
    def test_synced_gate_keeps_the_checker_and_changes_only_the_blocked_events(self):
        sync = yaml.load((WORKFLOWS / "sync-claude-config.yml").read_text(), Loader=yaml.BaseLoader)
        job = sync["jobs"]["sync"]
        repos = job["strategy"]["matrix"]["repo"]
        blocked = {"daodao-admin-ui", "daodao-ai-backend"}
        self.assertTrue(blocked.issubset(repos))
        step = next(s for s in job["steps"] if s["name"] == "Sync settings, workflows, and review scripts")
        original = (ROOT / GATE).read_text()
        trusted = yaml.load(original, Loader=yaml.BaseLoader)
        self.assertEqual(set(trusted["on"]), {"pull_request_target"})
        for repo in repos:
            with self.subTest(repo=repo), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                shutil.copytree(ROOT / ".github", root / ".github")
                for name in (".claude/settings.json", "plugin/hooks/check-read-access-evidence.py"):
                    (root / name).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(ROOT / name, root / name)
                env = {"PATH": os.environ["PATH"]}
                for key, value in step.get("env", {}).items():
                    env[key] = value.replace("${{ matrix.repo }}", repo)
                subprocess.run(["bash", "-eo", "pipefail", "-c", step["run"]], cwd=root, env=env, check=True)
                generated = (root / "target" / GATE).read_text()
                if repo not in blocked:
                    self.assertEqual(generated, original)
                    continue
                gate = yaml.load(generated, Loader=yaml.BaseLoader)
                self.assertEqual(gate["on"], {"pull_request": trusted["on"]["pull_request_target"]})
                self.assertEqual(gate["permissions"], {})
                self.assertEqual(gate["jobs"], trusted["jobs"])
                self.assertEqual(gate["jobs"]["evidence"]["permissions"],
                                 {"contents": "read", "pull-requests": "read"})
