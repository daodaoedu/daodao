---
name: release-prod
description: 把 dev 發到正式站（main）：整批發版（release/YYYY-MM-DD 五個 repo 依序合併）或單項 hotfix（hotfix/ 挑選 dev 已驗收的 commit），含備份、逐步部署確認、瀏覽器冒煙、tag／Release 與回滾。使用於「發版」「上線」「發到正式站」「release」「hotfix」「單獨上線」。只合到 dev 的收尾改用 verify-deploy。
---

# 正式站發版

本階段必做[全流程防錯與復盤](../../docs/ai-human-review-workflow.md#全流程防錯與復盤)：開始時查相關風險與前階段未解項，交接時附實際檢查、證據與短復盤。

完整步驟、指令與陷阱在 [發版手冊](../../docs/release-runbook.md)。本檔只寫執行規則與每一步的完成條件；開工前先讀手冊的對應章節。

## 0. 判斷模式

| 使用者說 | 模式 | 讀手冊 |
|---|---|---|
| 發版、整批上線、把 dev 發到正式站 | 整批發版 | 一、二 |
| 某個 issue／修正要單獨上線、hotfix | hotfix | 三（共用二的部署確認與冒煙） |

`dev` 與 `main` 差異大、要上的變更依賴其他未上線 commit 時，hotfix 改建議整批發版，說明依賴給使用者決定。

## 權限與確認點

正式站動作都是對外且難回復，下列每一項都要使用者在對話中明確點頭，前一步的同意不延伸到下一步：

- 合併每一個到 `main` 的 PR（每個 repo 各問一次，附上一步的冒煙結果）
- 修改 VPS 上的 `.env.prod`、GitHub environment secret、ruleset／分支保護
- 回滾、還原資料庫、手動觸發正式部署
- 打 tag 與建 Release（可在全部冒煙通過後一次問）

不需要問、直接做：開 `release/`／`hotfix/` 分支與 PR、跑 CI、備份、讀 log 與容器狀態、瀏覽器冒煙、寫發版紀錄。

絕不在對話、PR、issue、log 貼出 secret 或 `.env` 的值；比對用鍵名或 hash 前 8 碼。

## 執行規則

1. **建發版紀錄檔**（scratchpad），每一步完成就寫入：commit、CD run、容器 image、冒煙結果、回滾點、發現的問題。紀錄是交接正本，不靠對話記憶。
2. **發布順序硬性**：storage → ai-backend → server → admin-ui → f2e；沒變更的 repo 跳過。上一步沒過不進下一步。
3. **部署成功的判準**是正式站容器的 image tag 含 `main` HEAD 的 sha，加上冒煙通過；CD 綠燈只是前提。f2e 的 CD 由 `workflow_run` 觸發、列表一律顯示 `dev`，要看 run log 的 `BRANCH_NAME` 或直接看容器，不要因為篩不到就手動重部署。
4. **冒煙自己用瀏覽器做**（Claude in Chrome 等，使用者已登入），不列給人做。沒有瀏覽器工具時標記「畫面冒煙未完成」，不能用讀程式碼或 curl 代替。只有輸入帳密、付款、CAPTCHA、會寄給真實使用者的動作才交給人或先問。
5. **不在發版中途修無關問題**：發現的問題（安全、監控告警、舊 bug）記進紀錄、評估是否擋發版；不擋就發版後處理。需要調查時可另派 agent，但不能動正式環境。
6. **同一個錯誤連續兩次**：停下來寫已試過什麼、證據與假設，再決定下一步；不要反覆重跑部署。
7. 被拒絕的指令不要原樣重試；換成拆小的步驟或請使用者自己跑（`! <command>`）。

## 每步完成條件

| 階段 | 完成條件 |
|---|---|
| 發版前 | 差異盤點、上線範圍與功能開關決定、環境變數補齊（只比 hash）、migration 演練 0 失敗、發版／hotfix PR CI 全綠 |
| 開始前 | 正式資料庫完整 dump 且 `pg_restore --list` 成功、複製到 VPS 外；各服務目前 image 記為回滾點 |
| 每個 repo | PR 合併 → CD 成功 → 容器 image 對上新 sha 且 healthy → 冒煙通過 → 紀錄寫入 → 使用者點頭 |
| 收尾 | 涉及的 repo 都打 tag 並建 Release（tag 指向部署的 sha）；通知恢復 dev push；隔天確認排程；發版紀錄貼到 issue／Release |

## 交接格式

回報給使用者時：

- 每個 repo 一列：版本 sha、部署狀態、冒煙結果
- 待決策事項（下一步要不要合、是否回滾）放最後一行，一次只問一件
- 發現但未處理的問題分開列，標明是否擋發版
