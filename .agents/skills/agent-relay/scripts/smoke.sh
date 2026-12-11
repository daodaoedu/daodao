#!/usr/bin/env bash
# 用法：smoke.sh <workdir> <agent>...  — 並行跑同一題，檢查能否上網、回 URL、正常結束
W=$1; shift
mkdir -p "$W/smoke"
Q='抓 https://example.com/ 頁面，回答頁面的 H1 標題文字，並附來源 URL。查不到就說查不到。'
echo "$Q" > "$W/smoke/brief-smoke.md"
DIR=$(cd "$(dirname "$0")" && pwd)
for a in "$@"; do bash "$DIR/dispatch.sh" "$a" "$W/smoke/brief-smoke.md" "$W/smoke" smoke & done
wait
for a in "$@"; do
  f="$W/smoke/log-smoke-$a.txt"
  if grep -q "Example Domain" "$f" && grep -q "example.com" "$f" && tail -1 "$f" | grep -q "exit 0"; then
    echo "PASS $a"; else echo "FAIL $a  → 看 $f"; fi
done
