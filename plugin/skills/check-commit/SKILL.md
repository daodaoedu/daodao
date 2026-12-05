---
name: check-commit
description: commit 前執行格式化檢查與靜態分析，自動修復可修的錯誤。使用於「commit 前檢查」「跑 lint」「跑 typecheck」「格式化」，或 commit 流程的第一步。要產生 commit message 並 commit 改用 format-commit；要審查變更邏輯改用 review-change。
---

先讀 [AI 檢核與人工審核共用流程](../../docs/ai-human-review-workflow.md)，依當前客戶端可用工具執行；先完成適用檢核與修訂，再交人審核決策。


# Pre-Commit Check

本階段必做[全流程防錯與復盤](../../docs/ai-human-review-workflow.md#全流程防錯與復盤)：開始時查相關風險與前階段未解項，交接時附實際檢查、證據與短復盤；依本 skill 權限處理，不新增產品 AC。

commit 前的品質檢查。發現錯誤時先嘗試自動修復，修不了的再報告給使用者。

先確認 staged 範圍與相關未提交差異；只修本次授權檔案，格式工具會改其他檔案時改用可限制路徑的方式。驗證後 diff 有改變就重跑受影響檢查，不把舊版本結果當新版本通過。

CI 修復且已啟動回條時，另跑 [CI 修復證據檢查](../collect-pr-feedback/references/ci-repair.md) 的 `check --phase publish`；缺完整重現、只有局部探針或證據已過期，就保留為候選修法，不能以其他綠燈替代。

## 步驟 0：判斷指令入口（依 repo 而異）

- 有 `Makefile`（daodao-ai-backend、daodao-admin-ui）→ 用 `make check` / `make format` / `make lint`
- pnpm/npm 專案（daodao-f2e、daodao-server、daodao-worker 等）→ 用 package.json scripts：
  `pnpm format:check` / `pnpm format` / `pnpm lint` / `pnpm typecheck`（以該 repo 實際存在的 script 為準，先 `rg '"scripts"' -A 15 package.json` 確認）
- monorepo root（無 Makefile）→ 只跑 `pnpm vitest run bin/`（如有變更 bin/）

## 步驟 1：執行格式化檢查

1. 執行格式檢查（`make check` 或 `pnpm format:check`）
2. 如果有錯誤，執行自動修復（`make format` 或 `pnpm format`）
3. 再次執行檢查確認
4. 仍有錯誤 → 讀取錯誤訊息，手動修復對應檔案

## 步驟 2：執行靜態分析

1. 執行 lint（`make lint` 或 `pnpm lint`；TS 專案加跑 `pnpm typecheck`）
2. 如果有錯誤 → 讀取錯誤訊息，逐一修復
3. 修復後重新執行確認

## 步驟 2.5：檢查新增的註解

lint 不管註解寫得好不好（參考 pstack no-comments）。只看這次新增的行（`git diff --cached -U0 | grep '^+'`），有下列情況就改掉再 commit：

- **被註解掉的程式碼**：直接刪，git 歷史裡找得到
- **只是複述程式在做什麼**（「// 呼叫 API」「// 迴圈處理每一筆」）：刪掉；註解只留程式碼本身看不出來的「為什麼」——限制、事故來源、刻意的取捨
- **workaround 沒寫原因**：補上為什麼要繞、什麼條件下可以拿掉，有 issue 就附編號
- **TODO／FIXME 沒有對應卡**：補 issue 編號，或改成現在就做掉
- **註解密度跟周圍的程式不一致**：周圍幾乎沒註解就不要突然寫一大段；周圍每個函式都有說明就照著補

這一步要靠判斷，不做自動修復；改了註解之後重跑受影響的檢查。

## 步驟 3：執行變更對應的驗證（依類型對照，沒跑過不准 commit）

format/lint 過了 ≠ 行為對了。依 staged 變更的類型跑對應驗證：

| 變更類型 | 必跑驗證 |
|---|---|
| 有對應測試的程式碼（`__tests__/`、`*.test.*` 存在或同 PR 新增） | 跑該測試套件（如 `pnpm vitest run <dir>`）；bug fix 的 regression test 要先在修正前跑過一次並看到失敗 |
| CI workflow（`.github/workflows/*.yml`） | YAML parse 驗證；有 `workflow_dispatch` + `dry_run` 的，註記「push 後需 dry-run 一次」 |
| shell script（`*.sh`） | `bash -n` 語法檢查；有對應 `test-*.sh` fixture 就跑 |
| DB migration / SQL | 本地 DB apply + 冪等重跑（見 develop 規範） |
| UI 元件 | 瀏覽器快篩（見 develop Phase 2；此處不重複） |
| skill / prompt / 純文件 | 檢查文內引用的檔案路徑、指令、label 名稱實際存在（`ls` / `gh label list` 抽查） |

找不到任何可執行驗證的變更 → 在 commit 訊息或回報中明說「本變更以 X 方式驗證」或「無可執行驗證」，不可默默略過。

## 步驟 4：回報結果

- 全部通過 → 告知使用者可以 commit，並附一行「已跑驗證：<清單>」
- 有無法修復的錯誤 → AI 先定位原因、檢查可行修法與影響，附建議及阻塞證據；只有產品取捨、必要資訊或額外授權才交人決策，不要求人重新除錯
