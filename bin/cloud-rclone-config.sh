#!/usr/bin/env bash
# 雲端 session 用：從環境變數寫出 rclone 的 gdrive remote 設定檔。
# 不能直接用 RCLONE_CONFIG_GDRIVE_* 定義 remote：那種 remote 不會出現在 `rclone config dump`，
# upload-report.py 取 access token 時會找不到；rclone 刷新後的 token 也無處保存。
# 已有 gdrive remote 就不動（本機設定不受影響）。
#
# 需要的環境變數（設在雲端環境的 Environment variables，個人環境才放 token）：
#   DAODAO_GDRIVE_TOKEN          rclone authorize 印出的 token JSON（必填）
#   DAODAO_GDRIVE_CLIENT_ID      OAuth client（選填；不填用 rclone 內建）
#   DAODAO_GDRIVE_CLIENT_SECRET
#   DAODAO_REPORT_TEAM_DRIVE     團隊共用雲端硬碟 ID（選填）
set -euo pipefail

if rclone listremotes 2>/dev/null | grep -qx 'gdrive:' && rclone config dump 2>/dev/null | grep -q '"gdrive"'; then
  echo "rclone gdrive 已存在，不覆寫"
  exit 0
fi
[ -n "${DAODAO_GDRIVE_TOKEN:-}" ] || { echo "缺 DAODAO_GDRIVE_TOKEN，無法建立 gdrive remote" >&2; exit 1; }

# 直接寫設定檔，不把 token 放進 rclone 命令列參數（ps 看得到）
conf=$(rclone config file 2>/dev/null | tail -1)
conf=${conf:-$HOME/.config/rclone/rclone.conf}
mkdir -p "$(dirname "$conf")"
umask 077
{
  echo; echo '[gdrive]'
  echo 'type = drive'
  echo 'scope = drive.file'
  [ -n "${DAODAO_GDRIVE_CLIENT_ID:-}" ] && echo "client_id = ${DAODAO_GDRIVE_CLIENT_ID}" && echo "client_secret = ${DAODAO_GDRIVE_CLIENT_SECRET:-}"
  [ -n "${DAODAO_REPORT_TEAM_DRIVE:-}" ] && echo "team_drive = ${DAODAO_REPORT_TEAM_DRIVE}"
  echo "token = ${DAODAO_GDRIVE_TOKEN}"
} >>"$conf"
chmod 600 "$conf"
echo "已建立 rclone gdrive remote"
