#!/usr/bin/env bash
# 用法：status.sh <workdir> — 列出各工作包 log 狀態與產出檔
W=$1
echo "## logs"
for f in "$W"/log-*.txt; do [ -e "$f" ] || continue
  last=$(tail -1 "$f"); case "$last" in exit*) s=$last;; *) s="running";; esac
  printf "%-40s %s (%s lines)\n" "$(basename "$f")" "$s" "$(wc -l <"$f" | tr -d ' ')"
done
echo "## outputs"
ls -la "$W" | grep -E "w[0-9]+-.*\.(md|csv)$" | awk '{print $5"\t"$9}'
echo "## 自評缺漏（產出檔沒有『## 自評』）"
for f in "$W"/w*-*.md; do [ -e "$f" ] || continue; grep -q "## 自評" "$f" || echo "$(basename "$f")"; done
