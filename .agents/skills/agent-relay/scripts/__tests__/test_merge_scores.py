"""merge_scores.py：兩份獨立評分合併後，該裁定的列要被標出，其餘依門檻分級。
預期值依 SKILL.md 的評選規則推導：分差 ≥15、任一分項 0 分、只有一方評分 → 要裁定；
A ≥75、B 60–74、C <60。"""
import csv, subprocess, sys, tempfile, unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "merge_scores.py"


def run(a_rows, b_rows, check=True, a_encoding="utf-8"):
    d = Path(tempfile.mkdtemp())
    for name, rows, enc in (("a.csv", a_rows, a_encoding), ("b.csv", b_rows, "utf-8")):
        with open(d / name, "w", newline="", encoding=enc) as f:
            w = csv.writer(f); w.writerow(["id", "s_x", "s_y", "total"]); w.writerows(rows)
    r = subprocess.run([sys.executable, str(SCRIPT), str(d / "a.csv"), str(d / "b.csv"), str(d / "o.csv"), "--id", "id"],
                       capture_output=True, text=True)
    if not check:
        return r
    r.check_returncode()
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

    def test_blank_item_counts_as_no_evidence_and_needs_review(self):
        out = run([["a", 40, "", 80]], [["a", 40, 40, 80]])
        self.assertEqual(out["a"]["needs_review"], "True")
        self.assertIn("s_y", out["a"]["zero_items"])

    def test_total_not_matching_items_needs_review(self):
        out = run([["a", 10, 10, 90]], [["a", 45, 45, 90]])
        self.assertEqual(out["a"]["needs_review"], "True")

    def test_duplicate_id_in_one_file_is_rejected(self):
        r = run([["a", 40, 40, 80], ["a", 10, 10, 20]], [["a", 40, 40, 80]], check=False)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("a", r.stderr)

    def test_csv_with_utf8_bom_is_merged(self):
        # Excel 與部分 agent 會寫出帶 BOM 的 CSV，第一欄名稱不能因此變成 "\ufeffid"
        out = run([["a", 40, 40, 80]], [["a", 40, 40, 80]], a_encoding="utf-8-sig")
        self.assertEqual(out["a"]["tier"], "A")


if __name__ == "__main__":
    unittest.main()
