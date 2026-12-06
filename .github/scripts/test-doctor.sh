#!/usr/bin/env bash
# Regression tests for bin/doctor.sh（develop 環境檢查）。不連網：DOCTOR_SKIP_NETWORK=1。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DOCTOR="$ROOT/bin/doctor.sh"
SANDBOX=$(mktemp -d)
trap 'rm -rf "$SANDBOX"' EXIT
fail() { echo "❌ $1"; exit 1; }

run() {  # $1=額外 env（空白分隔 KEY=VAL） → 輸出存 $SANDBOX/out，回 exit code
  local code=0
  env -u DAODAO_DEV_LOGIN_SECRET -u DAODAO_QA_EMAIL -u CLAUDE_CODE_REMOTE \
    HOME="$SANDBOX/home" DAODAO_CONFIG_DIR="$SANDBOX/cfg" DOCTOR_SKIP_NETWORK=1 $1 \
    bash "$DOCTOR" >"$SANDBOX/out" 2>&1 || code=$?
  echo "$code"
}
has() { grep -q -- "$1" "$SANDBOX/out" || fail "$2：輸出應含「$1」：$(cat "$SANDBOX/out")"; }
hasnt() { ! grep -q -- "$1" "$SANDBOX/out" || fail "$2：輸出不應含「$1」"; }
mkdir -p "$SANDBOX/home" "$SANDBOX/cfg"

# 1. 雲端 session：不因「在雲端」本身失敗；改檢查雲端設定，並提醒移卡要交接、補法指向雲端設定
code=$(run "CLAUDE_CODE_REMOTE=true DAODAO_QA_EMAIL=a@b.c")
has "雲端 session" "雲端 session 標示"; has "GitHub MCP connector" "雲端移卡指向 MCP connector"
hasnt "缺 dev-login secret" "雲端 secret 由 network secret 注入，不要求本機檔"
hasnt "submodule" "雲端不檢查 monorepo submodule"
code=$(run "CLAUDE_CODE_REMOTE=true")
[ "$code" = 1 ] || fail "雲端缺 QA 信箱應 exit 1，實際 $code"
has "DAODAO_QA_EMAIL" "雲端 QA 信箱補法指向環境變數"
echo "✅ 雲端 session 改檢查雲端設定"

# 2. 缺 dev-login secret 與 QA 信箱 → 各自點名，不通過
code=$(run "")
[ "$code" = 1 ] || fail "缺 secret 應 exit 1，實際 $code"
has "缺 dev-login secret" "缺 secret"; has "缺 QA 信箱" "缺 QA 信箱"
echo "✅ 缺 dev-login secret／QA 信箱會點名"

# 3. 用環境變數提供 → 這兩項通過（不要求寫死某人的家目錄路徑）
run "DAODAO_DEV_LOGIN_SECRET=x DAODAO_QA_EMAIL=a@b.c" >/dev/null
hasnt "缺 dev-login secret" "環境變數提供 secret"; hasnt "缺 QA 信箱" "環境變數提供 QA 信箱"
echo "✅ 環境變數可提供 secret 與 QA 信箱"

# 4. 用設定檔提供；權限太寬要提醒
printf 'x\n' >"$SANDBOX/cfg/dev-login-secret"; chmod 644 "$SANDBOX/cfg/dev-login-secret"
printf 'a@b.c\n' >"$SANDBOX/cfg/qa-email"
run "" >/dev/null
hasnt "缺 dev-login secret" "設定檔提供 secret"; has "權限是 644" "secret 權限提醒"
chmod 600 "$SANDBOX/cfg/dev-login-secret"; run "" >/dev/null
hasnt "權限是" "600 不提醒"
echo "✅ 設定檔可提供 secret，權限太寬會提醒"

echo "✅ doctor regression tests passed"
