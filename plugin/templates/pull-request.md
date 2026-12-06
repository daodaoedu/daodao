## 問題與變更

<具體使用者問題，以及本 PR 改變的行為。>

schemaVersion: 1
templateVersion: 2

- 中央 Issue：<owner/repo#N + URL>
- 子 Issue：<owner/repo#N + URL；避免自動關閉中央卡>
- 本 PR 負責 AC／不包含範圍：<AC IDs／內容>
- 需求／POC／驗收報告／manifest：<URLs>
- Run ID／acceptance key／spec digest／POC digest：<值>

## 驗證證據

讀取權限驗證：<適用（附角色與資料矩陣）／不適用：具體原因>
- 驗證報告：<Google 文件報告連結；寫在含「報告」的這一行>
- 核心旅程矩陣摘要：<表格；沒有寫入路徑、也不涉權限讀取時改寫一行「核心旅程不適用：具體原因」>

「核心旅程不適用」只免矩陣，不免畫面證據：改到介面檔時仍要附報告連結，單一畫面的小改動可改貼前後截圖（`github.com/user-attachments/...`）。CI `pr-evidence-gate` 與本機 `pre-pr-gate.sh` 都會檢查這段。

## 安全前提

- <這個變更不會弄壞別處，是因為 ___>（第 <1–5> 級：1 只是這樣說／2 指出程式位置／3 推演過壞情況走不到／4 跑過真程式／5 在執行中的 app 重現；附證據）
- 已排除：<檢查過但不成立的風險與理由；沒有就寫 none>
- 高風險類別（auth、權限、個資、migration／schema、金流、資料刪除、併發）至少要第 4 級，做不到寫原因

## 風險與回復

AI 填寫，人確認。

- 風險：<低／中／高>，<一句原因；改到高風險類別就是高>
- 如何回復：<雙向門：revert 本 PR 即可／單向門（migration、資料刪改、已寄出的通知）：回復步驟與回不去的部分>
- 人確認：<待確認／已確認（誰、時間）>

## 受驗組合與驗證

| Repo | Base SHA | Head SHA | Patch digest（`git patch-id --stable`） | PR／依賴 | Backend image／schema version |
|---|---|---|---|---|---|
| <repo> | <完整 SHA> | <完整 SHA> | <digest> | <URL／順序> | <值或 N/A> |

| AC ID | 結果 | 真實後端 request／回讀／reload | 截圖／POC 對照 | 測試／CI 證據 |
|---|---|---|---|---|
| AC-01 | <狀態> | <URL> | <URL> | <URL> |

- 翻譯／API contract／migration 檢查：<結果與證據；不適用附理由>
- POC 未解差異／核准例外：<none 或差異 ID、批准 record 與版本>
- 獨立 review／finding disposition：<reviewer、目前 SHA、連結、未解 blocker>
- 額度或 auth 限制：<Claude/Codex 狀態、時間、影響；未知明寫 unknown>

## 合併與交付

- 人工驗收：<pending/approved/rejected、批准者、時間、GitHub record、acceptance key>
- 未完成／阻塞／責任人／下一步：<none 或內容>
- 部署順序／向後相容／smoke：<內容；回復方式寫在「風險與回復」>
- 中央及子 Issue 回寫／報告可讀性：<URLs、回讀時間、pending/synced/report-pending>
- 合併：人工；本 PR 合併不代表中央任務 Done，須完成契約中的部署與產品驗收。

新增 commit、rebase 或規格／POC 異動後，先比對 patch-id：值相同只更新 head SHA，證據沿用；值不同只重驗改到的範圍，並更新人工簽核。不要在 patch 已變的情況下沿用舊圖片而只換 SHA。
