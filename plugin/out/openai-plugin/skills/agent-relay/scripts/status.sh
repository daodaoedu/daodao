#!/usr/bin/env bash
# 用法：status.sh <workdir> — 列出各工作包 log 狀態與產出檔
W=$1
echo "## logs"
for f in "$W"/log-*.txt; do [ -e "$f" ] || continue
  last=$(tail -1 "$f"); case "$last" in exit*) s=$last;; *) s="running";; esac
  printf "%-40s %s (%s lines)\n" "$(basename "$f")" "$s" "$(wc -l <"$f" | tr -d ' ')"
done
echo "## outputs"
# 產出＝工作目錄第一層的 .md／.csv，扣掉流程檔（plan、progress、common-rules、brief-*、verify 任務以外的 log）
is_output() { case "$(basename "$1")" in plan.md|progress.md|common-rules.md|brief-*|log-*|last-*) return 1;; *.md|*.csv) return 0;; *) return 1;; esac; }
for f in "$W"/*; do [ -f "$f" ] && is_output "$f" && printf "%s\t%s\n" "$(wc -c <"$f" | tr -d ' ')" "$(basename "$f")"; done
echo "## 自評缺漏（.md 產出沒有『## 自評』）"
for f in "$W"/*.md; do [ -f "$f" ] && is_output "$f" || continue; grep -q "## 自評" "$f" || basename "$f"; done
