#!/usr/bin/env bash
# 用法：dispatch.sh <agent> <brief.md> <workdir> <wp-id>
# agent: codex | omp | opencode | claude
# 輸出：<workdir>/log-<wp>-<agent>.txt（最後一行 exit <code>）；codex 另存最後訊息 <workdir>/last-<wp>-codex.txt
set -u
AGENT=$1; BRIEF=$2; W=$3; WP=$4
PROMPT=$(cat "$BRIEF")
LOG="$W/log-$WP-$AGENT.txt"
: "${OMP_MODEL:=openrouter/meta/muse-ember-1.1:free}"
: "${OPENCODE_MODEL:=opencode/muse-ember-1.1-free}"
: "${CODEX_MODEL:=}"
: "${CLAUDE_MODEL:=}"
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
      --allowedTools "Read,Write,Edit,Glob,Grep,WebSearch,WebFetch,mcp__*" "$PROMPT" ;;
  *) echo "unknown agent: $AGENT" >&2; exit 2 ;;
esac > "$LOG" 2>&1 </dev/null
RC=$?
echo "exit $RC" >> "$LOG"
exit $RC
