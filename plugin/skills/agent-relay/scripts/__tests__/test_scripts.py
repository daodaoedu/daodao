"""dispatch.sh／status.sh 的行為：相對路徑工作目錄能用、未知 agent 也留下 exit 行、非 w<數字> 命名的產出也被列出。"""
import os, subprocess, tempfile, unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]


class Dispatch(unittest.TestCase):
    def test_relative_workdir_and_unknown_agent_still_logs_exit(self):
        base = Path(tempfile.mkdtemp())
        (base / "wd").mkdir(); (base / "wd" / "brief.md").write_text("hi")
        r = subprocess.run(["bash", str(SCRIPTS / "dispatch.sh"), "nosuch", "wd/brief.md", "wd", "wp1"],
                           cwd=base, capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        log = base / "wd" / "log-wp1-nosuch.txt"
        self.assertTrue(log.exists(), r.stderr)
        self.assertEqual(log.read_text().strip().splitlines()[-1], "exit 2")


class Status(unittest.TestCase):
    def test_lists_outputs_not_named_w_digit_and_flags_missing_self_review(self):
        wd = Path(tempfile.mkdtemp())
        (wd / "competitors.md").write_text("# x\n")
        (wd / "w1-matrix.md").write_text("# y\n## 自評\nok\n")
        for f in ("plan.md", "progress.md", "common-rules.md", "brief-competitors.md"):
            (wd / f).write_text("z")
        out = subprocess.run(["bash", str(SCRIPTS / "status.sh"), str(wd)], capture_output=True, text=True).stdout
        outputs, missing = out.split("## 自評缺漏")[0], out.split("## 自評缺漏")[1]
        self.assertIn("competitors.md", outputs)
        self.assertIn("w1-matrix.md", outputs)
        self.assertNotIn("plan.md", outputs)
        self.assertNotIn("brief-competitors.md", outputs)
        self.assertIn("competitors.md", missing)
        self.assertNotIn("w1-matrix.md", missing)


if __name__ == "__main__":
    unittest.main()
