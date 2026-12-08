# 驗證報告 → Google 文件 — 操作細節

verify 階段全部檢查點跑完、task.md「驗證」區塊寫好之後，額外產出一份 Google 文件版驗證報告，連結記入 task.md 並回寫 issue comment（finish 階段步驟 8）。

## 為什麼用腳本，不用 Drive connector

Google Drive 的 `create_file` MCP 工具只吃 inline `base64Content`，沒有「讀本機檔案路徑」這條路——截圖不管多小，都要整個讀進對話 context 才能塞給它，30 張截圖會非常浪費 token。而且只有 Claude Code 接了 Drive connector。改用 `upload-report.py`：截圖走 `rclone` 從硬碟同步，文件走 Drive API，全程不經過對話 context，只要能跑 shell 的平台（Claude Code、Codex）都用同一支。

## 一次性設定（每台機器只需做一次）

```bash
brew install rclone
rclone authorize "drive" "$DAODAO_GDRIVE_CLIENT_ID" "$DAODAO_GDRIVE_CLIENT_SECRET"   # 開瀏覽器走 OAuth，同意後把印出的 token JSON 存起來
rclone config create gdrive drive scope=drive.file \
  client_id="$DAODAO_GDRIVE_CLIENT_ID" client_secret="$DAODAO_GDRIVE_CLIENT_SECRET" \
  ${DAODAO_REPORT_TEAM_DRIVE:+team_drive=$DAODAO_REPORT_TEAM_DRIVE} \
  token='<上一步印出的 token JSON>'
```

- **client_id**：rclone 內建的共用 client_id 在 2026 年停用，新設定的人用島島的 OAuth client（`DAODAO_GDRIVE_CLIENT_ID`／`DAODAO_GDRIVE_CLIENT_SECRET`，向維護者索取，不進 repo）。還沒有團隊 client 時，照 <https://rclone.org/drive/#making-your-own-client-id> 自建，並把 OAuth 同意畫面發布為正式版（`drive.file` 是非敏感 scope，不需 Google 審查；停在測試版的 token 7 天就過期）
- **team_drive**：有設 `DAODAO_REPORT_TEAM_DRIVE`（團隊共用雲端硬碟 ID）時，報告集中放在共用雲端硬碟，成員離開也不會讓 PR 裡的連結失效；沒設就放在個人雲端硬碟的 `dev-task-verify-reports/`。共用雲端硬碟若被管理員禁止「知道連結的人可看」，圖片會嵌不進去，要請管理員對該雲端硬碟放行
- `scope=drive.file` 讓這個 remote 只能存取自己建立的檔案，不會拿到使用者整個 Drive 的權限
- 用哪個 Google 帳號完成瀏覽器授權，之後上傳的檔案就屬於哪個帳號——確認跟平常開文件用的帳號一致
- 設好後跑 `pnpm -s dev:doctor`，`gdrive` 那列要是 ✅

## 每個 task 的操作

1. **寫報告 HTML**（例如 `$TASK/notes/report.html`）：依 task.md 的「驗證」區塊逐項轉成 `<h3>檢查點</h3><p>描述</p><p><img src="evidence/<檔名>" width="480"></p>`，截圖一律寫成 `evidence/<檔名>`，上傳時腳本會換成 Drive 網址。**核心旅程矩陣整表轉成 `<table>` 放在最前面**（ID、旅程、類型、輸入、預期、實際狀態碼），每列旅程的截圖跟在表後；讀報告的人第一眼要看到「使用者能不能完成任務」，不是版面像不像。
2. **上傳**：
   ```bash
   python3 ${CLAUDE_PLUGIN_ROOT}/skills/develop/references/verify-report/upload-report.py \
     --slug <task-slug> --evidence "$TASK/evidence" \
     --html "$TASK/notes/report.html" --title "Task <n> 驗證報告"
   ```
   在 Codex 裡執行時，這個指令要連 Google API，sandbox 會擋網路：一開始就請求在 sandbox 外執行，不要先在 sandbox 內試。repo 的 `.codex/rules/daodao.rules` 已放行這個指令，信任專案後不會再跳核准。
   腳本**只上傳 HTML 引用到的截圖**到 `gdrive:dev-task-verify-reports/<task-slug>/evidence/`（evidence/ 裡的 log、API 回應、未遮罩截圖不會上傳）、替換 HTML 裡的截圖網址、建立 Google 文件，最後印出 `{"docUrl": ...}`。HTML 引用了 evidence/ 裡沒有的檔案會直接失敗並列出檔名，不會產出缺圖的報告。上傳前可用 `upload-report.py files --html <report.html> --evidence <dir>` 看會傳哪些檔。
3. **權限**：引用的截圖本身仍會公開，含信箱等個資的畫面先遮罩或裁切再放進報告（#451 曾把未遮罩截圖連同 log 整包同步上去）。一般產品任務維持預設的公開模式：task 資料夾與文件設成「知道連結的人都能看」（不會被搜尋索引，但連結外流就能被任何人開），PM 驗收要靠連結直接開。`dev-task-verify-reports/` 根資料夾本身就是公開的，放在底下的檔案都會繼承、事後在文件上刪不掉（`cannotDeletePermission`）。
4. **資安任務必用私人模式**：任務涉及認證、權限、secrets、注入、XSS／CSRF、個資，或基礎設施強化——只要報告會描述尚未修好的漏洞——上傳指令加 `--private`（或設 `DAODAO_VERIFY_REPORT_PRIVATE=1`；舊的 `--no-public` 現在等同 `--private`）。正式環境真實個資、機密商業資料也走這個模式。腳本會：
   - 放進不分享的 `daodao-verify-reports-private/<task-slug>/`；這個根資料夾若被分享出去，直接失敗、不上傳
   - 只在轉檔那一刻暫時開放 task 資料夾（Google 文件轉檔伺服器要公開抓得到截圖才嵌得進去），轉完立刻撤掉，並回讀資料夾、文件、截圖的權限確認沒有任何「知道連結的人」權限；撤不掉就以非零結束，不印出連結——這時不要貼任何連結，到 Drive 手動取消分享後重跑
   - Drive API 限流（`rateLimitExceeded`／429）會自動退避重試

   **私人報告的連結怎麼給**：公開 repo（daodao、daodao-f2e、daodao-server、daodao-ai-backend、daodao-admin-ui；以 `gh repo view <repo> --json visibility` 為準）的 issue 留言與 PR body **不要貼連結**，改寫「驗證報告為私人文件，需要請向維護者索取」，再用 Drive 直接分享給 reviewer 的帳號；私有 repo 只把連結放在 PR body，issue 留言同樣改寫那句話。task.md 照常記連結（不進 repo）。PR body「## 驗證證據」的報告那行寫 `- 驗證報告：驗證報告為私人文件，需要請向維護者索取`：`pr-evidence-gate`（CI）與 `pre-pr-gate.sh` 只認「驗證報告為私人文件」這句原文代替報告連結，換句話說（「私人檔案」「請找維護者」）一樣會被擋；這句只免連結，核心旅程矩陣、讀取權限宣告等其他證據要求照舊。不要為了過閘門貼出連結。
5. 把 `docUrl` 記進 task.md「驗證」區塊最上方，並帶進 finish 階段 issue comment（私人報告依上一步改寫）。

## finish 階段 issue comment 範本追加

```
## ✅ 驗收完成，已發 PR
- PR: [<repo>#<n>](<url>)
- 驗證報告（Google 文件，含截圖）: [Task <n> 驗證報告](<doc url>)（私人報告改寫：驗證報告為私人文件，需要請向維護者索取）
- 瀏覽器驗證：<通過項目摘要>
- Known incomplete scope: <none 或列項目>
```
