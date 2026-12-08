#!/usr/bin/env bash
# PreToolUse hook (Bash): 發 PR 前的 develop 驗收閘門
#
# 攔 `gh pr create`：cwd（或指令裡的 cd 路徑）在 worktrees/<task>/ 底下且有 task.md 時，依序檢查：
#   1. pr-status-not-verified   task.md Status 已離開 implementing／planning
#   2. pr-poc-compare-missing   有可互動 HTML 原型的 UI repo，必須做過 POC 並排量測比對
#   3. pr-journey-matrix-missing task.md「### 核心旅程矩陣」存在、含正常＋錯誤路徑列、全 ✅（或一行「核心旅程不適用：<原因>」）
#   4. pr-deferred-unlinked     task.md「## Deferred items」每項都有子 issue（#n）或「待開卡：<原因>」
#   5. pr-body-evidence-missing PR body 有「## 驗證證據」且含報告連結或不適用聲明
#   6. pr-fe-pattern-invalid    UI repo 手寫 HTML pattern 用 v flag 編不過（#188 的根因）；UNMATCHED 只 warn 留痕
#   7. pr-verify-unchecked      task.md「## 驗證」還有 `- [ ]` 未驗項目或「需要手動驗證」清單（#166：6 頁寫「需 OAuth 登入」就發 PR）
#   8. pr-layout-probe-missing  UI repo 缺「### 版面探針」表、表裡有 ❌、或沒有「版面探針不適用：<原因>」（#233：settings 每頁多 132px）
#
# 依據：ADR-0001 gates over guidelines——「skill 文件寫必做」擋不住忘記，改成機器攔。
# 教訓：#189（POC 比對漏做）、#171→#188（畫面驗過了、使用者建不了場次；deferred 項目只留在 comment）、
#       #166→#233（「需登入才能驗」的頁面沒驗就 merge，evidence 截圖是登入牆；settings 橫向溢出 132px 六個月沒人量到）。
# 逃生口：DEV_TASK_SKIP_GATE="<原因>"（全部閘門）或 DEV_TASK_SKIP_POC_GATE="<原因>"（相容舊名），都寫進 gate ledger 留痕。
# 預演：PRE_PR_GATE_PREVIEW=1 時一次列出閘門 1–8 的所有缺漏、不寫 gate ledger，有缺漏 exit 2。
#       develop verify 結束時用 pre-pr-gate-preview.sh 跑（gate ledger 裡 133 次擋下都是開 PR 當下才發現缺證據）。
# 既有 PR 重檢：`git push`、`gh pr ready` 前抓目前 branch 的 OPEN PR body（gh pr view），重跑閘門 5；
#       `gh pr edit --body/--body-file` 檢查新 body。只管 origin 是 daodaoedu/* 的 repo；
#       沒有 PR、gh 失敗或逾時就放行（gh 錯誤印 ⚠️），不因網路擋人。
#       教訓：#324——f2e#1126、server#588 開 PR 時閘門過了，PR #400 加了讀取權限宣告後，之後的 push 讓 CI pr-evidence-gate 紅。
set -euo pipefail

HOOKS_DIR="$(cd "$(dirname "$0")" && pwd)"
# 資安任務的私人驗證報告不貼連結（develop verify-report.md 步驟 4），只有這句原文能代替報告連結；與 CI check-pr-evidence.sh 同一句
PRIVATE_REPORT_MARKER='驗證報告為私人文件'
PLUGIN_ROOT="$(cd "$HOOKS_DIR/.." && pwd)"
source "$HOOKS_DIR/lib.sh"
hook_normalize_input

# jq 不在時不能默默放行：粗略比對 payload，看起來是在發 PR 就擋下並說明原因（fail closed）
if ! jq --version >/dev/null 2>&1; then
  if grep -qE 'gh[[:space:]]+pr[[:space:]]+create' <<<"$HOOK_RAW"; then
    echo "❌ pre-pr-gate 需要 jq 解析工具輸入，但找不到 jq；閘門無法判斷就不放行（brew install jq / apt install jq）" >&2
    exit 2
  fi
  exit 0
fi
cmd=$(echo "$HOOK_TOOL_INPUT" | jq -r '.command // empty' 2>/dev/null || true)
[ -z "$cmd" ] && exit 0
gate_mode=""
# 一律用 here-string 餵 grep -q／提早 exit 的 awk，不用 `printf | grep -q`：
# grep -q 命中就結束，寫端還在寫會收到 SIGPIPE（或 EPIPE「write error: Broken pipe」），
# 在 pipefail 下整條 pipeline 變成失敗，條件判斷反轉或 set -e 直接讓 hook exit 141。
if grep -qE '(^|[;&|[:space:]])gh[[:space:]]+pr[[:space:]]+create([[:space:]]|$)' <<<"$cmd"; then
  gate_mode=create
elif grep -qE '(^|[;&|[:space:]])gh[[:space:]]+pr[[:space:]]+edit([[:space:]]|$)' <<<"$cmd"; then
  gate_mode=edit
elif grep -qE '(^|[;&|[:space:]])gh[[:space:]]+pr[[:space:]]+ready([[:space:]]|$)' <<<"$cmd"; then
  gate_mode=ready
elif grep -qE '(^|[;&|[:space:]])git([[:space:]]+-C[[:space:]]+[^[:space:];&|]+)?[[:space:]]+push([[:space:]]|$)' <<<"$cmd"; then
  gate_mode=push
fi
[ -n "$gate_mode" ] || exit 0

cwd="$HOOK_CWD"
# 從 cwd、指令裡的 cd 路徑、或指令中任何含 /worktrees/<n>-<slug> 的路徑找任務資料夾。
# 引號要剝掉（cd "/a/worktrees/1-x/repo" 會連引號一起抓到，task.md 就找不到、整組閘門被繞過）。
# 指令裡的 cd 路徑優先於 session cwd：從 A 任務的 session 執行 `cd <B 任務>/repo && gh pr create`，要查的是 B 的 task.md。
task_dir=""
cd_paths=$(echo "$cmd" | grep -oE 'cd[[:space:]]+[^[:space:];&|]+' | awk '{print $2}' | tr -d "\"'" || true)
wt_paths=$(echo "$cmd" | tr "\"'" '  ' | grep -oE '[^[:space:];&|]*/worktrees/[^/[:space:];&|]+' || true)
for candidate in $cd_paths $wt_paths "$cwd"; do
  case "$candidate" in
    */worktrees/*)
      task_dir="${candidate%%/worktrees/*}/worktrees/$(echo "${candidate#*/worktrees/}" | cut -d/ -f1)"
      break
      ;;
  esac
done

skip_reason="${DEV_TASK_SKIP_GATE:-${DEV_TASK_SKIP_POC_GATE:-}}"
preview="${PRE_PR_GATE_PREVIEW:-0}"
preview_failed=0
# 預演不是真的發 PR，寫進 ledger 會讓「被擋幾次」的統計失真
[ "$preview" = 1 ] && LEDGER_FILE=/dev/null

# 統一的擋／略過處理：有 skip_reason 就留痕放行；預演只記下、繼續檢查下一道；否則印訊息並 exit 2
gate_fail() {
  local rule="$1" target="$2" message="$3"
  if [ "$preview" = 1 ]; then
    printf '%s\n\n' "$message" >&2
    preview_failed=1
    return 0
  fi
  if [ -n "$skip_reason" ]; then
    log_gate_event "$rule" "$target" "skip:$skip_reason" "develop"
    return 0
  fi
  printf '%s\n' "$message" >&2
  log_gate_event "$rule" "$target" "block" "develop"
  exit 2
}

# 取 task.md 某個標題底下、到下一個同級或更高級標題前的內容
section_body() {
  local file="$1" heading_re="$2" stop_re="$3"
  awk -v h="$heading_re" -v s="$stop_re" '
    found && $0 ~ s { exit }
    found { print }
    $0 ~ h { found = 1 }
  ' "$file"
}

# 從指令字串取 PR body（gh pr create／gh pr edit 共用）：$1=gh pr 子指令；設定 body_text、body_file_note
extract_cmd_body() {
  local sub="$1" body_file base candidate
  body_text=""
  body_file_note=""
  # 先抓引號包住的路徑（可含空白），再抓裸路徑
  body_file=$(echo "$cmd" | grep -oE -- '(--body-file|-F)([[:space:]]+|=)"[^"]+"' | head -1 | sed -E 's/^(--body-file|-F)([[:space:]]+|=)"//; s/"$//' || true)
  [ -n "$body_file" ] || body_file=$(echo "$cmd" | grep -oE -- "(--body-file|-F)([[:space:]]+|=)'[^']+'" | head -1 | sed -E "s/^(--body-file|-F)([[:space:]]+|=)'//; s/'\$//" || true)
  [ -n "$body_file" ] || body_file=$(echo "$cmd" | grep -oE -- '(--body-file|-F)([[:space:]]+|=)[^[:space:];&|]+' | head -1 | sed -E 's/^(--body-file|-F)([[:space:]]+|=)//' || true)
  if [ -n "$body_file" ]; then
    # 指令字串裡的 $TASK／${TASK}／$ROOT 不會被展開，hook 自己代入
    body_file=$(printf '%s' "$body_file" | sed -e "s|\${TASK}|$task_dir|g" -e "s|\$TASK|$task_dir|g" -e "s|\${ROOT}|${task_dir%/worktrees/*}|g" -e "s|\$ROOT|${task_dir%/worktrees/*}|g" -e "s|^~|$HOME|")
    for base in "" "$cwd/" "${task_dir:+$task_dir/}"; do
      candidate="${base}${body_file}"
      if [ -f "$candidate" ]; then body_text=$(cat "$candidate"); break; fi
    done
    if [ -z "$body_text" ]; then
      body_text="$cmd"   # heredoc 寫檔在同一指令裡：內容還在 cmd 字串中
      body_file_note="（--body-file 指向的檔案找不到：${body_file}；改讀指令字串）"
    fi
    return 0
  fi
  # Decode literal shell arguments without evaluating substitutions or commands.
  # Reading the entire command leaks the closing quote into the final Markdown row.
  body_text=$(python3 - "$cmd" "$sub" <<'PYBODY'
import shlex, sys
command, sub = sys.argv[1], sys.argv[2]
try:
    lexer = shlex.shlex(command, posix=True, punctuation_chars=';&|\n')
    lexer.whitespace = ' \t\r'
    lexer.whitespace_split = True
    lexer.commenters = ''
    tokens = list(lexer)
    start = next(i for i in range(len(tokens)-2) if tokens[i:i+3] == ['gh', 'pr', sub])
    args = tokens[start+3:]
    value_options = {'--title', '-t', '--base', '-B', '--head', '-H', '--repo', '-R',
                     '--label', '-l', '--reviewer', '-r', '--assignee', '-a', '--project', '-p',
                     '--milestone', '-m', '--template', '-T', '--recover',
                     '--add-label', '--remove-label', '--add-reviewer', '--remove-reviewer',
                     '--add-assignee', '--remove-assignee', '--add-project', '--remove-project'}
    body = None
    i = 0
    while i < len(args):
        token = args[i]
        if token and all(char in ';&|\n' for char in token):
            break
        if token in ('--body', '-b'):
            body = args[i+1]
            break
        if token.startswith('--body='):
            body = token[len('--body='):]
            break
        if token.startswith('-b') and len(token) > 2:
            body = token[2:]
            break
        i += 2 if token in value_options else 1
    # Keep the existing inline-heredoc path; never evaluate its shell syntax.
    print(command if body is not None and body.startswith('$(') else (body or ''))
except (ValueError, StopIteration, IndexError):
    print(command)
PYBODY
)
}

# 閘門 5 的檢查本體：$1=ledger target  $2=訊息裡的 body 名稱  $3=附加提示（可省略）；讀 body_text、body_file_note
check_body_evidence() {
  local target="$1" label="${2:-PR body}" hint="${3:-}" evidence_section read_access_problems
  evidence_section=$(awk '/^## 驗證證據/{f=1; next} f && /^## /{exit} f' <<<"$body_text")
  if ! grep -q '^## 驗證證據' <<<"$body_text"; then
    gate_fail "pr-body-evidence-missing" "$target" "$(cat <<EOF
❌ ${label} 缺「## 驗證證據」區塊${body_file_note}。需要：驗證報告連結 + 核心旅程矩陣摘要（或 task.md 那行「核心旅程不適用：<原因>」）。
   用 --body-file <notes/pr-body-<repo>.md>，範本見 develop references/phases/finish.md 步驟 8「開 PR」。${hint:+
$hint}
EOF
)"
  elif ! grep -qE 'https?://|核心旅程不適用[：:]' <<<"$evidence_section" \
    && ! grep -qF "$PRIVATE_REPORT_MARKER" <<<"$evidence_section"; then
    gate_fail "pr-body-evidence-missing" "$target" \
      "❌ ${label}「## 驗證證據」裡沒有驗證報告連結（https://…）或「${PRIVATE_REPORT_MARKER}」，也沒有「核心旅程不適用：<原因>」聲明。${hint:+
$hint}"
  elif [ "${is_ui_repo:-0}" = 1 ] && ! grep -E 'https?://' <<<"$evidence_section" | grep -q '報告' \
    && ! grep -qF "$PRIVATE_REPORT_MARKER" <<<"$evidence_section" \
    && ! grep -qE 'https://(github\.com/user-attachments/assets/|(private-)?user-images\.githubusercontent\.com/)' <<<"$evidence_section"; then
    # 「核心旅程不適用」只免旅程矩陣，UI repo 仍要畫面驗證報告（daodao-f2e #1307）
    gate_fail "pr-body-evidence-missing" "$target" \
      "❌ ${label}「## 驗證證據」沒有驗證報告連結：UI repo 的「核心旅程不適用」只免旅程矩陣，不免畫面證據：附 verify 第 7 步的 Google 文件驗證報告，小改動可改把前後截圖拖進 PR 描述（github.com/user-attachments 網址）。${hint:+
$hint}"
  fi

  if read_access_problems=$(printf '%s\n' "$body_text" | python3 "$HOOKS_DIR/check-read-access-evidence.py" --scope pr 2>&1); then
    :
  else
    gate_fail "pr-read-access-evidence-missing" "$target" "❌ ${label}：$read_access_problems${hint:+
$hint}"
  fi
}

# --- 既有 PR 重檢：git push／gh pr ready 讀 PR 目前的 body，gh pr edit 讀新 body（#324）---
# CI pr-evidence-gate 每次 push 都用 main 上最新的規則重讀 body；開 PR 後規則變了，只在 gh pr create 檢查就會漏。
# 只做閘門 5（task.md 類閘門在開 PR 時已檢查過）；查不到 PR 或 gh 失敗一律放行，不因網路擋人。
if [ "$gate_mode" != create ]; then
  # 要查的 repo：git -C <path>，否則指令裡最後一個 cd 路徑，否則 cwd
  repo_path=$(echo "$cmd" | grep -oE 'git[[:space:]]+-C[[:space:]]+[^[:space:];&|]+' | head -1 | awk '{print $3}' | tr -d "\"'" || true)
  [ -n "$repo_path" ] || repo_path=$(printf '%s\n' $cd_paths | tail -1)
  [ -n "$repo_path" ] || repo_path="$cwd"
  case "$repo_path" in
    "~"*) repo_path="$HOME${repo_path#\~}" ;;
    /*) ;;
    *) repo_path="$cwd/$repo_path" ;;
  esac
  # CI pr-evidence-gate 只在 daodaoedu 的 repo 上跑；其他 repo 不必多打一次 gh
  origin_url=$(git -C "$repo_path" remote get-url origin 2>/dev/null || true)
  grep -qiE 'github\.com[:/]daodaoedu/' <<<"$origin_url" || exit 0
  origin_repo=$(printf '%s' "$origin_url" | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
  # 重檢路徑沒有任務資料夾可判斷 repo：從 origin 推 UI repo，閘門 5 的「不適用仍要報告」才會生效
  case "${origin_repo##*/}" in daodao-f2e|daodao-admin-ui) is_ui_repo=1 ;; *) is_ui_repo=0 ;; esac
  recheck_hint="   這個檢查和 CI pr-evidence-gate 同一套規則；真的不適用時：DEV_TASK_SKIP_GATE=\"<原因>\" 再跑一次（會留痕）"

  if [ "$gate_mode" = edit ]; then
    extract_cmd_body edit
    [ -n "$body_text" ] || exit 0   # 沒改 body（改標題、加 label）就不管
    check_body_evidence "$origin_repo:gh-pr-edit" "新的 PR body" "$recheck_hint"
    exit 0
  fi

  # 刪 branch、推 tag、把 PR 轉回 draft 都不是要過 CI 的推送
  if [ "$gate_mode" = push ] && grep -qE '[[:space:]](--delete|-d|--tags)([[:space:]]|$)' <<<"$cmd"; then exit 0; fi
  if [ "$gate_mode" = ready ] && grep -qE '[[:space:]]--undo([[:space:]]|$)' <<<"$cmd"; then exit 0; fi
  pr_view=(gh pr view)
  if [ "$gate_mode" = ready ]; then
    pr_arg=$(echo "$cmd" | grep -oE 'gh[[:space:]]+pr[[:space:]]+ready[[:space:]]+[^-[:space:];&|][^[:space:];&|]*' | head -1 | awk '{print $4}' | tr -d "\"'" || true)
    [ -n "$pr_arg" ] && pr_view+=("$pr_arg")
  fi
  pr_view+=(--json "number,state,body")
  if command -v timeout >/dev/null 2>&1; then pr_view=(timeout 10 "${pr_view[@]}")
  elif command -v gtimeout >/dev/null 2>&1; then pr_view=(gtimeout 10 "${pr_view[@]}")
  fi
  gh_err=$(mktemp)
  trap 'rm -f "$gh_err"' EXIT
  if ! pr_json=$(cd "$repo_path" && GH_PROMPT_DISABLED=1 "${pr_view[@]}" 2>"$gh_err"); then
    grep -qi 'no pull requests found' "$gh_err" && exit 0   # branch 還沒有 PR
    echo "⚠️  pre-pr-gate：查不到 ${origin_repo} 既有 PR 的 body（gh 失敗或逾時），這次沒重檢「## 驗證證據」：$(head -c 200 "$gh_err" | tr '\n' ' ')" >&2
    log_gate_event "pr-recheck-unavailable" "$origin_repo" "warn" "develop"
    exit 0
  fi
  pr_state=$(printf '%s' "$pr_json" | jq -r '.state // empty' 2>/dev/null || true)
  [ "$pr_state" = OPEN ] || exit 0   # 已 merge／關閉的 PR，CI 不會再跑
  pr_number=$(printf '%s' "$pr_json" | jq -r '.number // empty' 2>/dev/null || true)
  body_text=$(printf '%s' "$pr_json" | jq -r '.body // ""' 2>/dev/null || true)
  body_file_note=""
  check_body_evidence "$origin_repo#$pr_number" "既有 PR #$pr_number 的 body" "$(cat <<EOF
   開 PR 之後規則變了也會被擋：push 前先補 body，gh pr edit $pr_number --body-file <檔>（新 body 一樣會先檢查）。
$recheck_hint
EOF
)"
  exit 0
fi

[ -z "$task_dir" ] && exit 0          # 不在 develop 任務內，不管
task_md="$task_dir/task.md"
if [ ! -f "$task_md" ]; then
  if [ "${DEV_TASK_DELIVERY_GATE_MODE:-off}" = block ]; then
    echo "❌ develop 目錄缺 task.md，無法核對交付契約" >&2
    exit 2
  fi
  exit 0
fi

# 目標 repo：cd 路徑或 cwd 中 worktrees/<task>/<repo>
repo_dir=""
for candidate in $cd_paths $wt_paths "$cwd"; do
  case "$candidate" in
    "$task_dir"/*) repo_dir=$(basename "$(echo "${candidate#"$task_dir"/}" | cut -d/ -f1)"); break ;;
  esac
done
# cd "$TASK/<repo>" 這種未展開的變數路徑抓不到 repo：退而從任務資料夾裡找唯一的 repo 目錄
if [ -z "$repo_dir" ]; then
  repo_candidates=$(find "$task_dir" -mindepth 1 -maxdepth 1 -type d -name 'daodao-*' 2>/dev/null | wc -l | tr -d ' ')
  [ "$repo_candidates" = 1 ] && repo_dir=$(basename "$(find "$task_dir" -mindepth 1 -maxdepth 1 -type d -name 'daodao-*')")
fi
is_ui_repo=0
case "$repo_dir" in daodao-f2e|daodao-admin-ui) is_ui_repo=1 ;; esac

# --- 閘門 1：task.md Status 必須離開 implementing ---
status_line=$(awk '/^## Status/{getline; print; exit}' "$task_md" | tr -d '[:space:]')
if [ -z "$status_line" ] || grep -qiE '^(implementing|planning)' <<<"$status_line"; then
  gate_fail "pr-status-not-verified" "$task_md" \
    "❌ task.md Status 仍是「${status_line:-空}」：verify 階段沒跑完不能發 PR（develop Phase 3 → Status: verified 後再進 finish）"
fi

# --- 閘門 2：有可互動 HTML 原型的 UI repo，必須做過 POC 並排量測比對 ---
has_poc=0
if compgen -G "$task_dir/poc/*.dc.html" >/dev/null 2>&1; then has_poc=1; fi
if [ -f "$task_dir/poc/index.html" ] && [ -f "$task_dir/poc/support.js" ]; then has_poc=1; fi

if [ "$has_poc" = 1 ] && [ "$is_ui_repo" = 1 ]; then
  ok=1
  [ -s "$task_dir/notes/poc-compare/report.md" ] || ok=0
  grep -q '^### POC 比對' "$task_md" || ok=0
  # 差異表裡的 ❌ 不能自行放過：要嘛修掉、要嘛使用者已確認（task.md 有這行）
  grep -q 'POC 差異決策已確認' "$task_md" || ok=0
  # probe 涵蓋率：poc-report.py 產的 coverage.json，required 類別缺一不可（config.mjs 的 categories.na 可豁免並留理由）
  cov="$task_dir/notes/poc-compare/coverage.json"
  cov_missing=""; cov_unresolved=""
  if [ -s "$cov" ]; then
    # jq 解析失敗或沒有 missing 陣列 → 不能當成「沒有缺漏」，明確標記並擋下（AI review #225 抓到的 fail-open）
    if cov_missing=$(jq -er '.missing | if type == "array" then join(", ") else error("missing 不是陣列") end' "$cov" 2>/dev/null); then
      [ -z "$cov_missing" ] || ok=0
    else
      cov_missing="(coverage.json 無法解析或缺 missing 陣列，請重跑 poc-report.py)"; ok=0
    fi
    # 兩邊都量不到的 probe＝選擇器沒對到，不能當成一致；舊版 poc-report 沒有這個欄位，要重跑
    if cov_unresolved=$(jq -er '.unresolved | if type == "array" then join("、") else error("unresolved 不是陣列") end' "$cov" 2>/dev/null); then
      [ -z "$cov_unresolved" ] || ok=0
    else
      cov_unresolved="(coverage.json 無法解析或缺 unresolved 陣列，請用新版 poc-report.py 重跑)"; ok=0
    fi
  else
    cov_missing="(沒有 coverage.json，請跑 poc-report.py)"; cov_unresolved="(未檢查：沒有 coverage.json)"; ok=0
  fi
  if [ "$ok" = 0 ]; then
    gate_fail "pr-poc-compare-missing" "$task_dir" "$(cat <<EOF
❌ 這個任務有可互動的 POC（$task_dir/poc/），但還沒做「POC 並排量測比對」就要發 $repo_dir 的 PR。
   需要：
   1. $task_dir/notes/poc-compare/report.md（getComputedStyle 量測差異表）
   2. task.md「驗證」區塊有「### POC 比對」差異表，且剩餘差異已用 AskUserQuestion 給使用者確認、寫下「POC 差異決策已確認」
   3. notes/poc-compare/coverage.json 的 required 類別全部有 probe（目前缺：${cov_missing:-無}）；真的沒有的類別在 config.mjs categories.na 寫理由
   4. coverage.json 沒有未解析的 probe（目前：${cov_unresolved:-無}）；選擇器沒對到元素就修 config.mjs 的選擇器，不要刪 probe
   做法見 $PLUGIN_ROOT/skills/develop/references/poc-compare.md
   真的不適用時：DEV_TASK_SKIP_GATE="<原因>" 再跑一次（會留痕）
EOF
)"
  fi
fi

# Read-access claims must be checked before core-journey N/A can skip its matrix.
if read_access_problems=$(python3 "$HOOKS_DIR/check-read-access-evidence.py" --scope task --file "$task_md" 2>&1); then
  :
else
  gate_fail "pr-read-access-evidence-missing" "$task_md" "❌ $read_access_problems"
fi

# --- 閘門 3：核心旅程矩陣（#188：畫面驗過了，使用者建不了場次）---
verify_journeys=$(python3 "$HOOKS_DIR/check-read-access-evidence.py" --scope task --file "$task_md" --emit-section)
if grep -qE '^核心旅程不適用[：:]' <<<"$verify_journeys"; then
  na_reason=$(grep -m1 -E '^核心旅程不適用[：:]' <<<"$verify_journeys" | sed -E 's/^核心旅程不適用[：:][[:space:]]*//')
  if [ -z "$na_reason" ] || grep -qE '^<.*>$' <<<"$na_reason"; then
    gate_fail "pr-journey-matrix-missing" "$task_md" \
      "❌ task.md 寫了「核心旅程不適用」但沒有具體原因。要寫清楚 diff 為什麼沒碰任何 form／mutation／controller，例如「純 CSS 對齊，diff 未碰任何 form／mutation／controller」"
  fi
  log_gate_event "pr-journey-matrix-na" "$task_md" "pass:$na_reason" "develop"
else
  matrix_rows=$(printf '%s\n' "$verify_journeys" | section_body - '^### 核心旅程矩陣' '^(#|##|###) ' \
    | sed -E 's/^[[:space:]]+//' | grep -E '^\|' | grep -vE '^\|[[:space:]]*(ID|-+)[[:space:]]*\|' | grep -vE '^\|[[:space:]-]*\|[[:space:]-]*\|' || true)
  # 模板佔位列不算已填：<…> 裡含非 ASCII（<建立 X>、<輸入>）或 <file:line>；真實輸入如 <script> 不受影響
  matrix_rows=$(echo "$matrix_rows" | LC_ALL=C grep -vE '<([^>|]*[^ -~][^>|]*|file:line)>' || true)
  problems=""
  if ! grep -q '^### 核心旅程矩陣' <<<"$verify_journeys"; then
    problems="task.md 沒有「### 核心旅程矩陣」區塊"
  elif [ -z "$matrix_rows" ]; then
    problems="矩陣沒有任何已填的旅程列（模板佔位列不算）"
  else
    # 每條旅程（第 2 欄）都要同時有「正常」與「錯誤路徑」（第 3 欄）——只有建立成功＋刪除失敗不算
    pair_problems=$(echo "$matrix_rows" | awk -F'|' '
      { j=$3; t=$4; gsub(/^[ \t]+|[ \t]+$/, "", j); gsub(/^[ \t]+|[ \t]+$/, "", t)
        if (j == "") next
        seen[j]=1; if (t ~ /正常/) ok[j]=1; if (t ~ /錯誤路徑/) err[j]=1 }
      END { for (j in seen) { if (!ok[j]) printf "旅程「%s」缺「正常」列（真實輸入送出成功）；", j; if (!err[j]) printf "旅程「%s」缺「錯誤路徑」列（寫入須 server 拒絕輸入；讀取須驗證拒絕存取且不含私人資料）；", j } }')
    [ -z "$pair_problems" ] || problems="$pair_problems"
    if grep -qE '⬜|❌' <<<"$matrix_rows"; then
      problems="${problems:+${problems}；}有 ⬜／❌ 列（未驗或未過）"
    fi
    bad_rows=$(echo "$matrix_rows" | grep -v '✅' || true)
    [ -z "$bad_rows" ] || problems="${problems:+${problems}；}有列缺 ✅（實際欄要有具體 HTTP／UI／job／SMTP 觀察值）"
  fi
  if [ -n "$problems" ]; then
    gate_fail "pr-journey-matrix-missing" "$task_md" "$(cat <<EOF
❌ 核心旅程矩陣沒過：$problems
   verify 階段每條寫入或讀取權限旅程需正常與錯誤路徑；寫入驗訊息與輸入保留，讀取驗拒絕存取及回應不含私人資料；「實際」依入口填實際 HTTP 狀態、UI 訊息、job ID／狀態轉換或 SMTP 收件結果，並附證據；背景工作不得用「未發請求」代替觀察值。
   格式與輸入目錄見 $PLUGIN_ROOT/skills/develop/references/journey-matrix.md
   任務沒有寫入、權限／隱私／篩選讀取變更時，才可在「## 驗證」寫核心旅程不適用：<具體原因>
   例外：DEV_TASK_SKIP_GATE="<原因>"（會留痕）
EOF
)"
  fi
fi

# --- 閘門 4：Deferred items 每項都要離開這台機器（子 issue 或明確待開卡）---
deferred=$(section_body "$task_md" '^## Deferred items' '^## ' | grep -E '^[[:space:]]*[-*] ' || true)
if [ -n "$deferred" ]; then
  unlinked=$(echo "$deferred" \
    | grep -viE '^[[:space:]]*[-*][[:space:]]*(none|無)[[:space:]]*$' \
    | grep -vE '#[0-9]+|/issues/[0-9]+|待開卡[：:][^<[:space:]]' || true)
  if [ -n "$unlinked" ]; then
    gate_fail "pr-deferred-unlinked" "$task_md" "$(cat <<EOF
❌ task.md「## Deferred items」有項目沒開子 issue、也沒寫明待開卡原因：
$(echo "$unlinked" | sed 's/^/   /')
   task.md 會在 cleanup 被刪，只留在 comment 裡的「之後再做」等於消失（#171 的「驗證紅框」就這樣變成 #188）。
   依 break-down-plan skill 在授權範圍開子 issue 後補 #<n>；沒有授權就寫「（待開卡：<原因>）」交人決定。
EOF
)"
  fi
fi

# --- 閘門 5：PR body 要帶「## 驗證證據」（CI pr-evidence-gate 讀的就是這段）---
extract_cmd_body create
check_body_evidence "$task_md"

# --- 閘門 6：前端手寫驗證規則要能編譯、要對得到 server 規則（#188 根因）---
# 腳本住在 monorepo root；sub-repo 同步來的 hook 從任務資料夾往上找 root（<root>/worktrees/<task>），不依賴 HOOKS_DIR 位置
parity_script=""
for candidate in "${task_dir%/worktrees/*}/scripts/check-validation-parity.py" "$HOOKS_DIR/../../scripts/check-validation-parity.py"; do
  [ -f "$candidate" ] && { parity_script="$candidate"; break; }
done
if [ "$is_ui_repo" = 1 ] && [ -d "$task_dir/$repo_dir" ]; then
  if [ -z "$parity_script" ] || ! command -v python3 >/dev/null 2>&1; then
    echo "⚠️  找不到 scripts/check-validation-parity.py 或 python3，前端驗證規則對齊未檢查（記錄為 pr-fe-parity-unavailable）" >&2
    log_gate_event "pr-fe-parity-unavailable" "$task_dir/$repo_dir" "warn" "develop"
  else
  # base 由腳本自動判斷（remote HEAD → origin/dev → origin/main），不寫死 origin/dev
  parity_json=$(python3 "$parity_script" --repo "$task_dir/$repo_dir" --base auto --task-md "$task_md" --json 2>/dev/null || true)
  if [ -n "$parity_json" ]; then
    invalid=$(echo "$parity_json" | jq -r '.counts.INVALID // 0' 2>/dev/null || echo 0)
    unmatched=$(echo "$parity_json" | jq -r '.counts.UNMATCHED // 0' 2>/dev/null || echo 0)
    if [ "$invalid" != "0" ]; then
      detail=$(echo "$parity_json" | jq -r '.rules[] | select(.status=="INVALID") | "   \(.file):\(.line)  \(.source)  — \(.detail)"' 2>/dev/null || true)
      gate_fail "pr-fe-pattern-invalid" "$task_dir/$repo_dir" "$(cat <<EOF
❌ 前端 HTML pattern 以瀏覽器的 v flag 編不過，等於沒有前端驗證（#188 根因）：
$detail
   規則要與 server openapi pattern 同源；修完重跑 scripts/check-validation-parity.py --repo <f2e> --task-md task.md
EOF
)"
    fi
    if [ "$unmatched" != "0" ]; then
      echo "⚠️  前端有 $unmatched 條手寫驗證規則在 openapi.json 找不到對應（可能前後端擋的不一樣）。請在核心旅程矩陣填 BE 規則來源並用錯誤輸入實測；明細：python3 scripts/check-validation-parity.py --repo $task_dir/$repo_dir --task-md $task_md" >&2
      log_gate_event "pr-fe-rule-unmatched" "$task_dir/$repo_dir" "warn" "develop"
    fi
  fi
  fi
fi

# --- 閘門 7：「## 驗證」不能留未驗項目（#166：task.md 列了 6 頁「需要手動驗證（需 Google OAuth 登入）」照樣發 PR）---
verify_body=$(section_body "$task_md" '^## 驗證' '^## ')
unchecked=$(printf '%s\n' "$verify_body" | grep -E '^[[:space:]]*[-*] \[ \]' | grep -v '豁免[：:]' || true)
manual_rows=""
if grep -qE '需要手動驗證|待手動驗證' <<<"$verify_body"; then
  # 標題底下到下一個標題前的所有實質列都算：表格資料列（排除分隔列與表頭）或 bullet 清單列
  manual_rows=$(awk '
    /需要手動驗證|待手動驗證/ { f = 1; next }
    f && /^[[:space:]]*#/ { exit }
    f && /^[[:space:]]*\|/ && !/^[[:space:]]*\|[[:space:]|:-]*$/ && !/^[[:space:]]*\|[[:space:]]*(項目|頁面|路徑|route|Route)[[:space:]]*\|/ { print; next }
    f && /^[[:space:]]*[-*] / { print }
  ' <<<"$verify_body" || true)
fi
if [ -n "$unchecked" ] || [ -n "$manual_rows" ]; then
  gate_fail "pr-verify-unchecked" "$task_md" "$(cat <<EOF
❌ task.md「## 驗證」還有沒驗完的項目就要發 PR：
$(printf '%s\n' "$unchecked" "$manual_rows" | sed '/^$/d; s/^/   /')
   每一項不是驗掉（打勾 + 截圖），就是由使用者明確豁免：在該行尾加「（豁免：<使用者說的原因>）」。
   「需要登入才能看」不是豁免理由——用 dev-login 端點（browser-verify.md §3a），登入牆截圖不算證據。
EOF
)"
fi

# --- 閘門 8：UI repo 必須跑過版面探針（#233：settings 十五頁 w-screen 疊在 md:pl-[132px] 上，每頁多 132px，六個月沒人量到）---
if [ "$is_ui_repo" = 1 ]; then
  if grep -qE '^版面探針不適用[：:]' "$task_md"; then
    probe_na=$(grep -m1 -E '^版面探針不適用[：:]' "$task_md" | sed -E 's/^版面探針不適用[：:][[:space:]]*//')
    if [ -z "$probe_na" ] || grep -qE '^<.*>$' <<<"$probe_na"; then
      gate_fail "pr-layout-probe-missing" "$task_md" \
        "❌ task.md 寫了「版面探針不適用」但沒有具體原因。UI repo 的 diff 沒碰任何頁面／版面時才適用，要寫清楚（例如「只改 i18n 字串，無 tsx／css 變更」）"
    fi
    log_gate_event "pr-layout-probe-na" "$task_md" "pass" "develop"
  else
    probe_rows=$(section_body "$task_md" '^### 版面探針' '^(#|##|###) ' | grep -E '^\|' | grep -vE '^\|[[:space:]-]*\|' | grep -v '^| 寬度' || true)
    probe_problem=""
    if ! grep -q '^### 版面探針' "$task_md"; then
      probe_problem="task.md 沒有「### 版面探針」區塊"
    elif [ -z "$probe_rows" ]; then
      probe_problem="「### 版面探針」表是空的"
    elif grep -q '❌' <<<"$probe_rows"; then
      probe_problem="探針表還有 ❌：
$(printf '%s\n' "$probe_rows" | grep '❌' | cut -c1-160 | sed 's/^/   /')"
    fi
    if [ -n "$probe_problem" ]; then
      gate_fail "pr-layout-probe-missing" "$task_md" "$(cat <<EOF
❌ 版面探針沒過：$probe_problem
   在 ${task_dir}/${repo_dir}/apps/product（f2e）或 ${task_dir}/${repo_dir}（admin-ui）底下跑：
     node $PLUGIN_ROOT/skills/develop/references/layout-probe.mjs --base http://localhost:<port> \\
       --routes <任務碰到的每條 route> --cookie "auth_token=<dev-login token>" --out $task_dir/evidence/verify-layout-probe
   把產出的 verify-layout-probe.md 貼進 task.md「## 驗證」底下；❌ 先修再重跑。
   diff 沒碰任何頁面／版面時，在「## 驗證」底下寫一行：版面探針不適用：<具體原因>
EOF
)"
    fi
  fi
fi

if [ "$preview" = 1 ]; then
  if [ "$preview_failed" = 1 ]; then
    echo "↑ 預演：以上是現在發 PR 會被擋的項目，補完再進 finish" >&2
    exit 2
  fi
  echo "✅ 預演：閘門 1–8 都會通過（閘門 9 交付契約不在預演範圍）" >&2
  exit 0
fi

# --- 閘門 9：試行交付契約。未完成真實 client pilot 前預設 off ---
delivery_mode="${DEV_TASK_DELIVERY_GATE_MODE:-off}"
case "$delivery_mode" in
  off) exit 0 ;;
  warn|block) ;;
  *) echo "❌ delivery gate mode 必須是 off／warn／block" >&2; exit 2 ;;
esac
# warn 以 subprocess 執行 block，保留診斷但不把缺 trace 包裝成完成。
if [ "$delivery_mode" = warn ]; then
  if DEV_TASK_DELIVERY_GATE_MODE=block bash "$0"; then exit 0; fi
  log_gate_event "pr-delivery-pilot" "$task_md" "warn:delivery-unverified" "develop"
  echo "⚠️ delivery gate 試行未通過；不代表已驗證操作 trace" >&2
  exit 0
fi
delivery_repo="$task_dir/$repo_dir"
delivery_artifact="$task_dir/agent-handoff.$repo_dir.json"
if [ -z "$repo_dir" ] || ! git -C "$delivery_repo" rev-parse --git-dir >/dev/null 2>&1; then
  echo "❌ delivery gate 無法定位 Git repo" >&2
  exit 2
fi
# 只解析 shell tokens，從不執行來源中的指令。
requested_base=$(python3 - "$cmd" <<'PYBASE'
import re, shlex, sys
if re.search(r'\\[;&|]', sys.argv[1]):
    raise SystemExit('delivery gate: escaped shell punctuation is unsupported; quote option values or use --body-file')
try:
    lexer = shlex.shlex(sys.argv[1].replace('\\\n', ''), posix=False, punctuation_chars=';&|\n')
    lexer.whitespace = ' \t\r'
    lexer.whitespace_split = True
    tokens = list(lexer)
except ValueError as exc:
    raise SystemExit(f'delivery gate: cannot parse shell command ({exc}); use --body-file and a literal --base')
starts = [i for i in range(len(tokens)-2) if tokens[i:i+3] == ['gh', 'pr', 'create']]
if len(starts) != 1:
    raise SystemExit('delivery gate: cannot identify a single PR command')
args = tokens[starts[0]+3:]
for i, token in enumerate(args):
    if token and all(char in ';&|\n' for char in token):
        args = args[:i]
        break
# Respect option values: a title named '-Bmain' is not a PR base flag.
value_options = {'--title', '-t', '--body', '-b', '--body-file', '-F', '--repo', '-R',
                 '--label', '-l', '--reviewer', '-r', '--assignee', '-a', '--project', '-p',
                 '--milestone', '-m', '--template', '-T', '--recover'}
base = ''
i = 0
while i < len(args):
    token = shlex.split(args[i])[0]
    if token in value_options:
        if i+1 >= len(args): raise SystemExit('delivery gate: missing option value')
        i += 2
        continue
    if token in ('--head', '-H') or token.startswith('--head=') or (token.startswith('-H') and len(token) > 2):
        raise SystemExit('delivery gate: explicit --head is unsupported; open the validated task branch')
    if token in ('--base', '-B'):
        if i+1 >= len(args): raise SystemExit('delivery gate: missing --base value')
        base = shlex.split(args[i+1])[0]
        i += 2
        continue
    if token.startswith('--base='):
        base = token.split('=', 1)[1]
    elif token.startswith('-B') and len(token) > 2:
        base = token[2:]
    i += 1
if base and (base.startswith('-') or '$' in base or '`' in base):
    raise SystemExit('delivery gate: unresolved PR base; use a literal branch')
print(base)
PYBASE
) || { echo "❌ delivery gate：無法解析 PR base" >&2; exit 2; }
base_ref=""
if [ -n "$requested_base" ]; then
  base_ref="refs/remotes/origin/$requested_base"
  if ! git -C "$delivery_repo" rev-parse --verify "$base_ref" >/dev/null 2>&1; then
    echo "❌ delivery gate：缺 PR base ${requested_base}；先 fetch" >&2
    exit 2
  fi
else
  base_ref=$(git -C "$delivery_repo" symbolic-ref -q refs/remotes/origin/HEAD || true)
fi
if [ -z "$base_ref" ]; then
  for ref in refs/remotes/origin/main refs/remotes/origin/dev; do
    if git -C "$delivery_repo" rev-parse --verify "$ref" >/dev/null 2>&1; then base_ref="$ref"; break; fi
  done
fi
if [ -z "$base_ref" ]; then
  echo "❌ delivery gate 缺 origin default branch；先 fetch 並設定 origin/HEAD" >&2
  exit 2
fi
delivery_base=$(git -C "$delivery_repo" merge-base HEAD "$base_ref") || {
  log_gate_event "pr-delivery-unverified" "$delivery_artifact" "block:merge-base" "develop"
  echo "❌ delivery gate：無法計算 merge-base；先 fetch 並確認 PR base" >&2
  exit 2
}
delivery_args=(--repo "$delivery_repo" --artifact "$delivery_artifact" --base "$delivery_base")
if [ "${DEV_TASK_REQUIRE_TRACE:-0}" = 1 ]; then delivery_args+=(--require-trace); fi
if ! python3 "$HOOKS_DIR/check-agent-delivery.py" "${delivery_args[@]}"; then
  log_gate_event "pr-delivery-unverified" "$delivery_artifact" "block" "develop"
  echo "❌ delivery gate：任務紀錄、Git diff 或 capture 不一致；不能發 PR" >&2
  exit 2
fi
log_gate_event "pr-delivery-manifest-verified" "$delivery_artifact" "pass:git-and-evidence-only" "develop"

exit 0
