# 查核與回收 DEV 驗收占用

適用於同一台機器、同一個本機占用簿。這個流程只釋放本機保留，不刪除 DEV 資料、不改帳號角色、不關 GitHub 卡片。原任務仍負責清理與回讀。詳見[情境契約](../../plugin/skills/verify-deploy/references/acceptance-scenarios.md)。

## 先查核

在 daodao 根目錄執行，需要能讀取該組織 Issue 的 GitHub CLI。

```sh
state="${DAODAO_ACCEPTANCE_STATE_DIR:-$HOME/.daodao/acceptance-reservations/dev}"
pnpm -s tsx bin/pipeline/acceptance-scenario-cli.ts reconcile --state-dir "$state"
```

預設唯讀。輸出逐筆列出 issue、generation、負責任務、契約摘要、資源類型與用法。保留中或待處理的原因如下。

| 狀態 | 下一步 |
| --- | --- |
| not-completed | 確認是否仍在進行、取消，或該代晚於上次結案。取消走原手動流程。 |
| github-unavailable | 確認 GitHub CLI 連線與權限後重查。 |
| contract-missing | 找原任務的完整契約，先用 check 確認 RETAINED 且摘要符合，再用同一契約 acquire 補備份。找不到時保留，不猜內容。 |
| contract-invalid | 核對私人檔案權限、摘要、負責任務和資源。不要直接改占用簿。 |
| approval-missing、approval-invalid、approval-changed | 原任務尚未完成審核或核准內容變動，重新查核。 |
| cleanup-invalid | 核對清理結果、摘要與時間。重新關卡後需新回讀。 |
| report-unverified | 查正式 PM 身分、完整通過標記、同卡留言與內容摘要。部分通過不能自動回收。 |
| ready | 核准和證據符合，預覽尚未寫入。 |
| released | 已經由原本的 release 在鎖內重新核對並記錄。 |

出現缺件或錯誤時 exit 1。過期和關卡本身都不會解除占用。不要為了消除衝突重建占用簿。

## 準備核准

新取得的契約會以正規化 JSON 寫入 `$state/contracts/<contractDigest>.json`，含帳號資料，不提交版本庫。所有目錄使用 0700，檔案使用 0600，必須屬於目前使用者。核准另放在 `$state/approved`。人工確認原任務的完整 PM 通過報告、清理範圍與真實回讀後，才可放入核准。工具只能對照已審核的紀錄，無法判斷人寫的回讀是否屬實。

兩份 JSON 都需要原契約的 `issue` 完整 URL、`generation` 與 `contractDigest`。額外欄位如下。

* `<contractDigest>.cleanup.json` 包含 `checkedAt`（最新關卡且 PM 通過後的含時區 ISO 時間）、`result`（字串 `pass`）和 `observations`（非空字串陣列，逐項記錄清理前後結果及來源）。不放憑證。
* 最後放入 `<contractDigest>.json`，包含布林值 `approved` 為 true、正整數 `commentId`、`author` 為指定 PM 的 GitHub 登入名、`bodySha256` 為 GitHub API 留言 body 原始 UTF-8 摘要、`cleanupSha256` 為上述回讀檔完整位元組摘要。兩者使用 SHA-256 小寫十六進位。核准檔代表授權自動釋放該代，不能用未審草稿測試。

## 執行時機

* 將 `--apply` 加在唯讀命令最後，會逐筆重新核對並釋放所有符合條件的已核准保留。部分缺件時其他合格項仍可能已釋放，依報告逐筆確認。
* CLI 的 acquire 遇到衝突時，只查核有核准檔的相衝批次。釋放成功後自動重試一次，其他阻擋仍然有效。原本的 check、直接呼叫底層函式、GitHub 關卡及不同機器不會觸發這個動作。
* 只有標準 PM PASS 報告可走自動流程。既有手動 release 仍要求正式結果和清理證據。若資料夾權限不符、狀態鎖被占用或檔案毀損，保留現況交由原任務查明。
