"""merge_scores.py：兩份獨立評分合併後，該裁定的列要被標出，其餘依門檻分級。
預期值依 SKILL.md 的評選規則推導：分差 ≥15、任一分項 0 分、只有一方評分 → 要裁定；
A ≥75、B 60–74、C <60。"""
import csv, subprocess, sys, tempfile, unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "merge_scores.py"


def run(a_rows, b_rows):
    d = Path(tempfile.mkdtemp())
    for name, rows in (("a.csv", a_rows), ("b.csv", b_rows)):
        with open(d / name, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f); w.writerow(["id", "s_x", "s_y", "total"]); w.writerows(rows)
    subprocess.run([sys.executable, str(SCRIPT), str(d / "a.csv"), str(d / "b.csv"), str(d / "o.csv"), "--id", "id"],
                   check=True, capture_output=True)
    return {r["id"]: r for r in csv.DictReader(open(d / "o.csv", encoding="utf-8"))}


class MergeScores(unittest.TestCase):
    def test_tiers_by_average(self):
        out = run([["a", 40, 35, 75], ["b", 30, 30, 60], ["c", 30, 29, 59]],
                  [["a", 40, 35, 75], ["b", 30, 30, 60], ["c", 30, 29, 59]])
        self.assertEqual((out["a"]["tier"], out["b"]["tier"], out["c"]["tier"]), ("A", "B", "C"))
        self.assertTrue(all(r["needs_review"] == "False" for r in out.values()))

    def test_gap_at_threshold_needs_review_and_no_tier(self):
        out = run([["a", 40, 40, 80]], [["a", 35, 30, 65]])
        self.assertEqual(out["a"]["needs_review"], "True")
        self.assertEqual(out["a"]["tier"], "")

    def test_gap_below_threshold_is_tiered(self):
        out = run([["a", 40, 40, 80]], [["a", 35, 31, 66]])
        self.assertEqual(out["a"]["needs_review"], "False")
        self.assertEqual(out["a"]["tier"], "B")  # avg 73

    def test_zero_item_from_either_scorer_needs_review(self):
        out = run([["a", 40, 40, 80]], [["a", 80, 0, 80]])
        self.assertEqual(out["a"]["needs_review"], "True")
        self.assertEqual(out["a"]["zero_items"], "s_y")

    def test_scored_by_only_one_side_needs_review(self):
        out = run([["a", 40, 40, 80], ["b", 40, 40, 80]], [["a", 40, 40, 80]])
        self.assertEqual(out["b"]["needs_review"], "True")


if __name__ == "__main__":
    unittest.main()
