#!/usr/bin/env bash
# develop 環境檢查：每台機器、每個 session 開工前跑一次（pnpm -s dev:doctor）。
# 只讀狀態、不改任何設定；有 ❌ 就 exit 1，並印出補法。本機與雲端 session（CLAUDE_CODE_REMOTE=true）
# 檢查項目不同：雲端沒有 monorepo submodule、gh 走 GitHub proxy、dev-login secret 由 network secret 注入。
# 起因：daodao-f2e #1307 在沒設定的雲端 session 跑 develop，缺報告憑證，agent 用「不適用」繞過驗證報告。
#
# 環境變數（測試用）：DOCTOR_SKIP_NETWORK=1 跳過連網檢查（gh API、Drive、dev-login）。
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CFG="${DAODAO_CONFIG_DIR:-$HOME/.config/daodao}"
CLOUD_DOC="plugin/skills/develop/references/cloud-session.md"
REPORT_DOC="plugin/skills/develop/references/verify-report.md"
fails=0
cloud=0; [ "${CLAUDE_CODE_REMOTE:-}" = true ] && cloud=1
ok()   { printf '✅ %s\n' "$1"; }
warn() { printf '⚠️  %s\n   → %s\n' "$1" "$2"; }
bad()  { printf '❌ %s\n   → %s\n' "$1" "$2"; fails=$((fails + 1)); }
net()  { [ "${DOCTOR_SKIP_NETWORK:-}" != 1 ]; }

echo "== 執行環境 =="
if [ "$cloud" = 1 ]; then
  ok "雲端 session（依 ${CLOUD_DOC} 檢查）"
else
  ok "本機 session"
fi

if git -C "$ROOT" remote get-url origin 2>/dev/null | grep -qiE 'daodaoedu/daodao(\.git)?$'; then
  ok "daodao repo（${ROOT}）"
else
  bad "doctor 不在 daodao repo 裡執行" "本機：git clone https://github.com/daodaoedu/daodao；雲端：把 daodaoedu/daodao 也掛進 session"
fi
if [ "$cloud" = 0 ]; then
  # 在 worktrees/ 的任務 worktree 裡跑時，submodule 在主 checkout（git common dir 的上一層）
  MAIN=$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir 2>/dev/null)/.." 2>/dev/null && pwd || echo "$ROOT")
  missing_sub=""
  for r in daodao-f2e daodao-server daodao-storage; do
    [ -e "$MAIN/projects/$r/.git" ] || missing_sub="$missing_sub $r"
  done
  if [ -z "$missing_sub" ]; then ok "projects/ submodules 已初始化"
  else bad "projects/ 缺 submodule：${missing_sub}" "git submodule update --init"; fi
fi

echo "== 工具 =="
for t in git gh jq python3 node pnpm rclone; do
  if command -v "$t" >/dev/null 2>&1; then ok "$t"
  elif [ "$cloud" = 1 ]; then bad "缺 ${t}" "加進雲端環境的 setup script（見 ${CLOUD_DOC}）"
  else bad "缺 ${t}" "brew install ${t}"; fi
done

if [ "$cloud" = 0 ]; then
  if [ -d "$HOME/.claude/plugins/cache/daodao/daodao" ]; then
    ok "daodao plugin 已安裝（$(ls "$HOME/.claude/plugins/cache/daodao/daodao" | sort -V | tail -1)）"
  else
    warn "找不到 Claude Code 的 daodao plugin" "/plugin install daodao@daodao（Codex 使用者可略過）"
  fi
fi

if [ -n "${CHROME_PATH:-}" ] || ls "$HOME/Library/Caches/ms-playwright"/chromium-* >/dev/null 2>&1 || ls "$HOME/.cache/ms-playwright"/chromium-* >/dev/null 2>&1; then
  ok "瀏覽器（Playwright Chromium 或 CHROME_PATH）"
else
  warn "找不到 Playwright Chromium（畫面驗證、版面探針要用）" "npx playwright install chromium"
fi

echo "== GitHub =="
if [ "$cloud" = 1 ]; then
  # 雲端 gh 走 GitHub proxy：REST 可用、GraphQL 一律 403，所以 gh pr／gh issue／Projects v2 都不能用
  if net; then
    if gh api repos/daodaoedu/daodao --jq .full_name >/dev/null 2>&1; then ok "可存取中央 repo daodaoedu/daodao（REST）"
    else bad "無法存取 daodaoedu/daodao（中央卡、Refs）" "開 session 時把 daodaoedu/daodao 也掛進來"; fi
  fi
  warn "雲端 VM 內 board.ts 移卡會 403（GitHub proxy 擋 GraphQL）" "改用 GitHub MCP connector 移卡（見 ${CLOUD_DOC}「雲端移卡」）；沒接 connector 就交接給本機"
elif gh auth status >/dev/null 2>&1; then
  scopes=$(gh auth status 2>&1 | grep -i 'token scopes' || true)
  if [ -n "$scopes" ] && ! grep -q "'project'" <<<"$scopes"; then
    bad "gh token 沒有 project scope（移 Planning board 卡會失敗）" "gh auth refresh -s project"
  else
    ok "gh 已登入"
  fi
  if net; then
    if gh api graphql -f query='{viewer{login}}' >/dev/null 2>&1; then ok "GitHub GraphQL 可用"
    else bad "GitHub GraphQL 不可用（被限流或網路問題）" "限流時見 move-board-card"; fi
    if gh api repos/daodaoedu/daodao --jq .full_name >/dev/null 2>&1; then ok "可存取中央 repo daodaoedu/daodao"
    else bad "無法存取 daodaoedu/daodao（中央卡、board）" "請維護者把你加進 daodaoedu org"; fi
  fi
else
  bad "gh 未登入" "gh auth login -s project"
fi

echo "== dev 登入與 QA 信箱 =="
secret="${DAODAO_DEV_LOGIN_SECRET:-}"
if [ -z "$secret" ] && [ -f "$CFG/dev-login-secret" ]; then
  secret=$(tr -d '[:space:]' <"$CFG/dev-login-secret")
  # GNU stat 先試：GNU 的 -f 是查檔案系統且會成功，BSD 版放前面會在 Linux 印出整段檔案系統資訊
  perm=$(stat -L -c '%a' "$CFG/dev-login-secret" 2>/dev/null || stat -L -f '%Lp' "$CFG/dev-login-secret" 2>/dev/null)
  [ "$perm" = 600 ] || warn "$CFG/dev-login-secret 權限是 ${perm}" "chmod 600 $CFG/dev-login-secret"
fi
if [ -z "$secret" ] && [ "$cloud" = 0 ]; then
  bad "缺 dev-login secret" "向維護者索取 daodao-server 的 DEV_LOGIN_SECRET，存到 $CFG/dev-login-secret（chmod 600），或設 DAODAO_DEV_LOGIN_SECRET"
elif net; then
  # mode=user + 不存在的信箱：secret 對回 404、錯回 401；不建帳號、不寄信。
  # 雲端沒有本機 secret 時不帶 header，由 network secret 在 proxy 注入
  headers=(-H 'content-type: application/json')
  [ -n "$secret" ] && headers+=(-H "x-dev-login-secret: ${secret}")
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST https://server-dev.daodao.so/api/v1/auth/dev-login \
    "${headers[@]}" -d '{"email":"doctor-check@daodao.invalid","mode":"user"}' --max-time 15 || true)
  case "$code" in
    404|200) ok "dev-login 可用（server-dev 回 ${code}）" ;;
    401|403)
      if [ "$cloud" = 1 ] && [ -z "$secret" ]; then bad "dev-login 被拒（server-dev 回 ${code}）" "雲端環境加 network secret：host server-dev.daodao.so、header x-dev-login-secret（見 ${CLOUD_DOC}）"
      else bad "dev-login secret 錯誤（server-dev 回 ${code}）" "重新向維護者索取"; fi ;;
    *) bad "連不到 server-dev（回 ${code:-無回應}）" "本機檢查網路；雲端把 server-dev.daodao.so 加進 network 允許網域" ;;
  esac
else
  ok "dev-login 已設定（未連網確認）"
fi
if [ -n "${DAODAO_QA_EMAIL:-}" ] || [ -s "$CFG/qa-email" ]; then ok "QA 信箱已設定"
elif [ "$cloud" = 1 ]; then bad "缺 QA 信箱（dev 冒煙建帳號用，不可自己編地址）" "雲端環境變數設 DAODAO_QA_EMAIL"
else bad "缺 QA 信箱（dev 冒煙建帳號用，不可自己編地址）" "把自己的信箱存到 $CFG/qa-email，或設 DAODAO_QA_EMAIL"; fi

echo "== 驗證報告上傳 =="
# 雲端由 bin/cloud-rclone-config.sh 從環境變數寫出設定檔（環境變數定義的 remote 不會出現在 config dump）
if command -v rclone >/dev/null 2>&1 && rclone listremotes 2>/dev/null | grep -qx 'gdrive:'; then
  if net; then
    if rclone lsd gdrive: --max-depth 1 >/dev/null 2>&1; then ok "rclone gdrive 可連線"
    else bad "rclone gdrive 連不上（token 過期或 client_id 失效）" "照 ${REPORT_DOC}「一次性設定」重設"; fi
  else
    ok "rclone gdrive 已設定"
  fi
elif [ "$cloud" = 1 ]; then
  bad "缺 rclone remote「gdrive」" "雲端環境變數設 DAODAO_GDRIVE_TOKEN 後跑 bash bin/cloud-rclone-config.sh（見 ${CLOUD_DOC}）"
else
  bad "缺 rclone remote「gdrive」" "照 ${REPORT_DOC}「一次性設定」"
fi

echo
if [ "$fails" -gt 0 ]; then
  echo "❌ ${fails} 項未通過：缺的能力對應的步驟要停下交接，不要用「不適用」繞過。"
  exit 1
fi
echo "✅ develop 環境齊全"
