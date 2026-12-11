#!/usr/bin/env python3
"""合併兩份獨立評分 CSV，標出要裁定的列並分級。
用法：merge_scores.py a.csv b.csv out.csv --id <id欄位> [--gap 15]
兩份 CSV 都要有 id 欄位與 total 欄位，分項欄位以 s_ 開頭（例 s_intent）。
要裁定（needs_review）：只有一方評分、分差 ≥ gap、任一分項為 0 或空白（沒證據）、total 不等於分項加總。
同一份 CSV 內 id 重複時直接報錯，不靜默覆蓋。
輸出欄位：id, total_a, total_b, gap, zero_items, total_mismatch, needs_review, avg, tier
"""
import csv, sys, argparse
p = argparse.ArgumentParser(); p.add_argument("a"); p.add_argument("b"); p.add_argument("out")
p.add_argument("--id", required=True); p.add_argument("--gap", type=float, default=15)
o = p.parse_args()


def load(f):
    rows, dup = {}, set()
    for r in csv.DictReader(open(f, encoding="utf-8-sig")):
        k = r[o.id]
        if k in rows:
            dup.add(k)
        rows[k] = r
    if dup:
        sys.exit(f"{f}: 重複的 {o.id}: {', '.join(sorted(dup))}")
    return rows


def num(x):
    try: return float(x)
    except (TypeError, ValueError): return None


def item_cols(r): return [c for c in r if c.startswith("s_") and not c.endswith(("_why", "_url"))]


A, B = load(o.a), load(o.b)
rows = []
for k in sorted(set(A) | set(B)):
    ra, rb = A.get(k), B.get(k)
    ta = num(ra["total"]) if ra else None; tb = num(rb["total"]) if rb else None
    # 空白或非數字的分項＝沒證據，視同 0 分
    zeros = sorted({c for r in (ra, rb) if r for c in item_cols(r) if not num(r[c])})
    mismatch = any(r and num(r["total"]) is not None and
                   abs(sum(num(r[c]) or 0 for c in item_cols(r)) - num(r["total"])) > 1e-9
                   for r in (ra, rb))
    missing = ta is None or tb is None
    gap = abs(ta - tb) if not missing else None
    avg = (ta + tb) / 2 if not missing else None
    review = missing or gap >= o.gap or bool(zeros) or mismatch
    tier = "" if review else ("A" if avg >= 75 else "B" if avg >= 60 else "C")
    rows.append({"id": k, "total_a": ta, "total_b": tb, "gap": gap, "zero_items": ";".join(zeros),
                 "total_mismatch": mismatch, "needs_review": review, "avg": avg, "tier": tier})
fields = ["id", "total_a", "total_b", "gap", "zero_items", "total_mismatch", "needs_review", "avg", "tier"]
w = csv.DictWriter(open(o.out, "w", encoding="utf-8", newline=""), fieldnames=fields)
w.writeheader(); w.writerows(rows)
n = sum(r["needs_review"] for r in rows)
print(f"{len(rows)} rows, {n} need review, A={sum(r['tier']=='A' for r in rows)} B={sum(r['tier']=='B' for r in rows)} C={sum(r['tier']=='C' for r in rows)}")
