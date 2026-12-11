#!/usr/bin/env bash
# 用法：dispatch.sh <agent> <brief.md> <workdir> <wp-id>
# agent: codex | omp | opencode | claude
# 輸出：<workdir>/log-<wp>-<agent>.txt（最後一行 exit <code>）；codex 另存最後訊息 <workdir>/last-<wp>-codex.txt
set -u
AGENT=$1; BRIEF=$2; W=$3; WP=$4
PROMPT=$(cat "$BRIEF") || exit 2
# 先轉成絕對路徑：後面會 cd "$W"，相對路徑的 LOG／-o 會變成 $W/$W/...
W=$(cd "$W" && pwd) || exit 2
LOG="$W/log-$WP-$AGENT.txt"
: "${OMP_MODEL:=openrouter/meta/muse-ember-1.1:free}"
: "${OPENCODE_MODEL:=opencode/muse-ember-1.1-free}"
: "${CODEX_MODEL:=}"
: "${CLAUDE_MODEL:=}"
# claude worker 預設不放行任何 MCP（使用者可能裝了會寫入或查正式 DB 的 MCP）；
# 調研要用的唯讀工具逐一列出，例：CLAUDE_EXTRA_TOOLS="mcp__groundlane__web_search,mcp__groundlane__web_fetch"
: "${CLAUDE_EXTRA_TOOLS:=}"
cd "$W" || exit 2
case "$AGENT" in
  codex)
    codex --search exec -s workspace-write --skip-git-repo-check -C "$W" \
      ${CODEX_MODEL:+-m "$CODEX_MODEL"} -o "$W/last-$WP-codex.txt" "$PROMPT" ;;
  omp)
    omp -p --model "$OMP_MODEL" "$PROMPT" ;;
  opencode)
    opencode run -m "$OPENCODE_MODEL" "$PROMPT" ;;
  claude)
    claude -p ${CLAUDE_MODEL:+--model "$CLAUDE_MODEL"} --permission-mode acceptEdits \
      --allowedTools "Read,Write,Edit,Glob,Grep,WebSearch,WebFetch${CLAUDE_EXTRA_TOOLS:+,$CLAUDE_EXTRA_TOOLS}" "$PROMPT" ;;
  *) echo "unknown agent: $AGENT"; false ;;
esac > "$LOG" 2>&1 </dev/null
RC=$?
case "$AGENT" in codex|omp|opencode|claude) ;; *) RC=2 ;; esac
echo "exit $RC" >> "$LOG"
exit $RC
