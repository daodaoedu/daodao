# 在雲端 session 跑 develop（選用）

> 建議改用 Desktop 的 Local 或 Remote Control：跟本機完全一樣，不用下面任何設定。2026-12-06 實測：未設定的雲端 session 沒有 daodao plugin、hooks 不執行（掛多個 repo）、GraphQL 403、沒有 GitHub MCP、dev-login 401、沒有 rclone。

雲端 session（claude.ai/code、手機、Desktop 選 Cloud，`CLAUDE_CODE_REMOTE=true`）可以跑完整 develop，但雲端 VM 是全新的 Ubuntu，本機的憑證、monorepo 與 GitHub 權限都不在，要先設定**雲端環境**（claude.ai/code → 環境設定，一個人設一次，之後每個 session 沿用）。平台行為依 [cloud-environments](https://code.claude.com/docs/en/cloud-environments)（2026-12-06 查證）。

## 跟本機的差異

| 項目 | 本機 | 雲端 |
|---|---|---|
| 任務隔離 | `worktrees/<n>-<slug>/` + task.md | session 本身就是隔離環境；task.md 放 `~/tasks/<n>-<slug>/task.md`，**不放進任何 repo**（#1258 的 task.md 曾被「移到雲端」commit 進 daodao-f2e） |
| 中央卡、Refs | `gh issue` | 開 session 時把 `daodaoedu/daodao` 跟要改的 repo 一起掛進來；issue／留言用 REST：`gh api repos/daodaoedu/daodao/issues/<n>/comments -f body=@file` |
| 開 PR | `gh pr create` | GitHub proxy 擋 GraphQL，`gh pr` 會 403；用內建 GitHub 工具或 `gh api repos/<owner>/<repo>/pulls -f ...`。body 一樣要有「## 驗證證據」，CI pr-evidence-gate 照樣檢查 |
| 移 Planning board 卡 | `board.ts set` | `board.ts` 走 GraphQL，在 VM 內會 403。改用 GitHub MCP connector（流量走 Anthropic 伺服器，不經 VM 的 GitHub proxy），步驟見下方「雲端移卡」。沒接 connector 才在 PR body 與 issue comment 寫「待本機移卡：<n> → <status>」交接 |
| 發 PR 前閘門 | plugin hook pre-pr-gate | 掛多個 repo 時 repo hooks 不載入，hook 也只攔 `gh pr create`；以 CI pr-evidence-gate 為準，發 PR 前自己逐項對 finish.md 的閘門清單 |
| dev-login | `~/.config/daodao/dev-login-secret` | network secret（agent 看不到值，見下） |
| 驗證報告上傳 | rclone `gdrive` remote | 環境變數＋`bin/cloud-rclone-config.sh`（見下） |
| 瀏覽器 | Playwright | VM 內建 Chrome（`CHROME_PATH`），`npx playwright install chromium` 亦可 |

## 雲端環境一次性設定

1. **安裝 plugin**：repo 宣告的 marketplace 雲端不會自動加入，到 claude.ai 的 plugin 設定把 `daodao` 加到帳號（見 [Install a plugin](https://code.claude.com/docs/en/plugins/install) 的 Cloud session 分頁）。
2. **Network access**：選 Custom，允許網域加 `server-dev.daodao.so`、dev 前端網域、`www.googleapis.com`、`oauth2.googleapis.com`、`drive.google.com`，並勾選 Allow package managers；或直接選 Full。
3. **Network secret（dev-login）**：Add secret → host `server-dev.daodao.so`、header 名稱 `x-dev-login-secret`、清空 prefix、值貼 dev-login secret（向維護者索取）。之後呼叫 dev-login **不要帶這個 header**，proxy 會自動加上。
4. **Environment variables**（同一環境的使用者都讀得到，token 只放個人環境）：
   ```
   DAODAO_QA_EMAIL=<自己的信箱>
   DAODAO_GDRIVE_TOKEN=<本機 rclone authorize 印出的 token JSON，單行>
   DAODAO_GDRIVE_CLIENT_ID=<團隊 OAuth client，選填>
   DAODAO_GDRIVE_CLIENT_SECRET=<選填>
   DAODAO_REPORT_TEAM_DRIVE=<團隊共用雲端硬碟 ID，選填>
   ```
5. **Setup script**（每個新環境跑一次，會被快取）：
   ```bash
   #!/bin/bash
   command -v rclone >/dev/null || (curl -fsSL https://rclone.org/install.sh | sudo bash)
   ```

## 雲端移卡（GitHub MCP connector）

先在 claude.ai 的 connector 設定加入 GitHub MCP（`https://api.githubcopilot.com/mcp/`），授權時要能存取 daodaoedu org。照 `board.ts set` 的順序做，每一步都要成功才做下一步：

1. 移到 Acceptance 時先指派 PM（`peggy1213-create`）：指派失敗就不移卡，避免卡片停在 Acceptance 卻沒有 PM
2. `projects_write` → `update_project_item`：owner `daodaoedu`、project_number `10`、item_owner `daodaoedu`、item_repo `daodao`、issue_number `<n>`、updated_field `{"name":"Status","value":"<status>"}`。卡不在 board 上時先用 `add_project_item`
3. 要改類別時同樣用 `update_project_item`，updated_field 改成 `{"name":"類別","value":"<類別>"}`
4. 回讀：`projects_get` → `get_project_item`，field_names `["Status","類別"]`，值不符就當失敗回報，不要宣稱已移卡

Status 與類別的可用值以 `bin/pipeline/types.ts` 的 `BOARD.statusOptions`／`categoryOptions` 為準。

## 每個 session 開工

```bash
cd <daodao 的 checkout>
bash bin/cloud-rclone-config.sh   # 從 DAODAO_GDRIVE_TOKEN 寫出 gdrive remote；已存在就跳過
pnpm -s dev:doctor                # 雲端模式：檢查中央 repo、dev-login、QA 信箱、rclone
```

doctor 有 ❌ 的項目，對應步驟就停下交接；不能用「不適用」帶過。
