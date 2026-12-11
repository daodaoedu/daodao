#!/usr/bin/env python3
"""合併兩份獨立評分 CSV，標出要裁定的列並分級。
用法：merge_scores.py a.csv b.csv out.csv --id <id欄位> [--gap 15]
兩份 CSV 都要有 id 欄位與 total 欄位，分項欄位以 s_ 開頭（例 s_intent）。
輸出欄位：id, total_a, total_b, gap, zero_items, needs_review, avg, tier
"""
import csv, sys, argparse
p = argparse.ArgumentParser(); p.add_argument("a"); p.add_argument("b"); p.add_argument("out")
p.add_argument("--id", required=True); p.add_argument("--gap", type=float, default=15)
o = p.parse_args()
def load(f): return {r[o.id]: r for r in csv.DictReader(open(f, encoding="utf-8"))}
A, B = load(o.a), load(o.b)
def num(x):
    try: return float(x)
    except: return None
rows = []
for k in sorted(set(A) | set(B)):
    ra, rb = A.get(k), B.get(k)
    ta = num(ra["total"]) if ra else None; tb = num(rb["total"]) if rb else None
    zeros = sorted({c for r in (ra, rb) if r for c, v in r.items() if c.startswith("s_") and num(v) == 0})
    missing = ta is None or tb is None
    gap = abs(ta - tb) if not missing else None
    avg = (ta + tb) / 2 if not missing else None
    review = missing or gap >= o.gap or bool(zeros)
    tier = "" if review else ("A" if avg >= 75 else "B" if avg >= 60 else "C")
    rows.append({"id": k, "total_a": ta, "total_b": tb, "gap": gap, "zero_items": ";".join(zeros),
                 "needs_review": review, "avg": avg, "tier": tier})
w = csv.DictWriter(open(o.out, "w", encoding="utf-8", newline=""), fieldnames=list(rows[0]) if rows else ["id"])
w.writeheader(); w.writerows(rows)
n = sum(r["needs_review"] for r in rows)
print(f"{len(rows)} rows, {n} need review, A={sum(r['tier']=='A' for r in rows)} B={sum(r['tier']=='B' for r in rows)} C={sum(r['tier']=='C' for r in rows)}")
