---
name: verify-deploy
description: PR merge 後由 AI 查核合併、驗收與部署證據，更新適用文件並自審，交人審閱未完成事項。使用於「merge 了」「PR 合併了」「收尾」「部署好了嗎」「dev 冒煙」。PR 還沒 merge、要處理留言或 CI 改用 collect-pr-feedback；PM 驗收 Acceptance 卡改用 test-acceptance；只移 board 卡改用 move-board-card。
---

# Post-Merge Wrap-up

本階段必做[全流程防錯與復盤](../../docs/ai-human-review-workflow.md#全流程防錯與復盤)：開始時查相關風險與前階段未解項，交接時附實際檢查、證據與短復盤；依本 skill 權限處理，不新增產品 AC。

AI 完成適用的證據查核、文件修訂與自審，人審核結果及尚待決策事項。合併、部署與功能可用是不同事實，不能互相替代。

共用的準備、操作、證據及資料生命週期依[驗證配方](../../docs/verification-recipe.md)；本skill另外核對部署版本、工程交接收據與Planning狀態，不以共用配方取代正式PM規則。

## 0. 先確定收尾目標

PM 卡的「合併＋冒煙」標準交付包含 §2.5 的 PM 同帳號重播、還原保留資料、移 Acceptance 與發布交接；既有授權涵蓋這些標準輸出，不等使用者再次催促。工程冒煙 PASS 不是本流程的停止點。只有使用者明確限縮範圍，或查證後仍無法自行排除的外部阻擋，才保留未完成狀態；「還沒準備 PM 資料／沒開始重播」是待做工作，不是 blocker。

先從[帳號名錄](../test-acceptance/references/actors.json)依[驗收帳號指引](../test-acceptance/references/environment.md#測試帳號)確認每個角色。工程可用已授權的同帳號 dev-login 執行[唯讀前置檢查](references/acceptance-actor-preflight.md)及網頁重播。Google 重新驗證只影響需要它的步驟，其他可驗項繼續。

準備 fixture 前先審查資料生命週期：從實際 scheduler／時間判定、consume 操作及外部更新來源，列出每筆必要值與已知轉移；不能用「目前 active」推論直到 PM 驗完都有效。依 [收尾完成契約](references/closeout-contract.md) 保存來源與審查，選擇能涵蓋保留期限的資料。

開始前先分開 **工程冒煙後可清理** 與 **保留給 PM** 的資料。PM 資料契約先列帳號／角色、入口、必要值、每一步預期、重設方式與期限；依[情境與占用契約](references/acceptance-scenarios.md)逐卡記錄資源及 read/write/consume，登記共用占用與保留安排；準備、重建或清理資料時走[已整合的異動攔截入口](references/acceptance-mutation-guard.md)，不能繞過保留中的 claim；不能清掉其他待驗卡使用的父層組織／場次。後面的同帳號實跑引用同一份契約，不在工程清理後才補想驗收資料。

對預設 PM 卡，在 daodao checkout root 註冊本輪任務（`TASK` 為實際 task 目錄）：

```bash
python3 plugin/hooks/check-post-merge-closeout.py begin \
  --task-dir "$TASK" --issue https://github.com/daodaoedu/daodao/issues/<n>
```

此指令新建 version 2 的 `post-merge-closeout.json`；續用舊收據不會自動升版。version 1 的 check／Stop 相容不代表具備生命週期保護；交驗前必須人工審查並補齊 lifecycle 證據、明確升為 version 2，再跑 preflight（見完成契約）。並以 `CODEX_THREAD_ID` 或明確 `--session-id` 綁定本 session。無 session ID 的客戶端使用 `--no-bind`，結束前仍手動執行檢查，不宣稱 Stop 自動攔截。`acceptance:engineering` 卡沿用既有工程驗收路徑，不填假的 PM 證據；使用者明確要求只做較小範圍時，記錄原話與未完成事項，不能擅自把完整 PM 交付改成 smoke-only。

收據格式、合法 blocked 與平台限制見 [收尾完成契約](references/closeout-contract.md)。

## 1. 確認合併與範圍

- 使用 `gh pr view` 或實際可用的 GitHub MCP 查 PR state、mergedAt、merge commit、base 與相關 Issue。Claude／Codex 依 callable inventory 使用等效工具，不依賴特定 hooks 或提問工具。
- 使用者說已 merged 可作為查核線索；無法讀遠端時標示「使用者回報，未遠端驗證」，先整理本機候選修訂，不宣稱已驗證合併或進行不可逆收尾。
- 未 merged 就不執行 merge 收尾；可回報目前證據與待完成項目。
- 讀取目前工作樹狀態及此次 PR 的實際 diff，保留他人修改；需要合併後程式時用唯讀 ref 或隔離 checkout，不強制切換／重設共享工作樹。

## 2. AI 核對需求與證據

- 從 PR／Issue 連結找已確認 PRD、既有 FRD、開發計畫與驗收紀錄，保留原 FR／TP／AC ID。
- 核對此次合併涵蓋哪些需求、哪些仍未完成。依目前 commit 分列程式實作、測試、部署、目標環境操作證據；未執行就記未驗證。
- 自動部署 workflow 成功只能支持該工作實際完成的步驟；確認環境與 revision 後才能更新部署狀態。功能可用仍需相應驗收證據。
- 部分完成、驗收失敗或缺少環境證據，不勾選整份需求完成，也不直接把中央 Issue 標 Done。中央 Issue 的 Done 只由 PM 驗收通過（關 issue）產生；唯一例外是掛 `acceptance:engineering` 的工程驗收卡，冒煙全部 ✅ 時由本 skill 關 issue（見 §2.5 第 5 步）。

## 2.5 目標環境冒煙（寫入或讀取權限變更必做）

合併與部署都不證明使用者能完成任務：#179 是 server 合併後 dev DB 缺欄位，任何建立場次都 500，由使用者在 dev 撞到。這一步用 PR 自己承諾的核心旅程，在部署後的環境再走一次。

1. **取得矩陣**：從 PR body「## 驗證證據」或 task.md「### 核心旅程矩陣」取全部旅程列（格式見 develop 的 [journey-matrix.md](../develop/references/journey-matrix.md)）。讀取權限適用時一併取 [角色與資料矩陣](../develop/references/read-access-verification.md)，不可因沒有寫入或新增端點而跳過。PR 寫 `核心旅程不適用` 時先核對 diff 與讀取權限不適用理由；兩類行為都不涉及才記原因後跳過。
2. **確認部署 revision**：查該 repo CD run 是否已部署合併後 commit（run URL、環境、revision）；跨 repo 依實際依賴（通常 storage → server／AI backend → f2e）逐一記錄環境、revision 與成功 run，全部到位才算環境就緒；不能漏掉列表／搜尋實際呼叫的 AI 服務。未到位就停在「已合併，待部署」，不冒煙、不回報可用。
3. **重跑旅程**：在部署後環境（dev 前端 + server-dev，或 PR 標明的目標環境）用瀏覽器或 curl 重跑**全部正常列 + 至少一列錯誤路徑**；bug 卡另外照 task.md 的 `REPRO-01` 重跑原本的通報路徑，攔 response 記狀態碼；登入與工具選擇沿用 develop 的 [browser-verify.md](../develop/references/browser-verify.md)。
   - **讀取權限旅程**：沿用同一組 fixture，核對目前登入的實際使用者 ID／角色與 membership，從使用者入口一路走到詳情、打卡／留言等受影響下游。依矩陣重驗本人、同範圍、範圍外、退出／移除及未登入；不適用角色保留具體理由。檢查原始回應的私人內容排除，不只看 200／403。快取適用時先成功讀取、確認命中，再撤權後重讀；期限適用時驗臨界當日與隔日。無法在 dev 安全造出時間邊界時，附真實 DB 邊界測試證據並明列部署後未重做項目，不假稱全旅程通過。
   - **原生 App 才適用**：核對可安裝 preview build／安裝連結、測試裝置與實際版本；OTA success／Expo web 僅是各自證據。
   - **2026-10-29 起 App 暫不由 PM 驗收**（沒有可安裝測試版，避免卡片一直卡在 Acceptance）：只改 App 的卡改走工程驗收——補掛 `acceptance:engineering`，冒煙（Expo web 或模擬器）全部 ✅ 就依第 5 步留「工程驗收通過」留言並關 issue，不進 Acceptance。網頁＋App 混合的卡照常交 PM，但交接留言的 PM 步驟只寫網頁，App 步驟放「已知限制／這次沒做的」並註明「App 暫不驗收」。規則見 move-board-card「誰驗收」。
   - **測試帳號 email 只能用使用者指定的 QA 信箱**（`~/.config/daodao/qa-email`，plus 別名 `<base>+qa<issue#>@<domain>`）。dev 走真 SMTP，自己編的地址會把退信灌進維運信箱（#218 實例見 browser-verify.md §3a）。能用 `dev-login mode=user` 登既有帳號就別建新帳號。
   - **冒煙完清理測試資料**：本次新建的 QA 帳號先退訂 `PUT /users/me isSubscribeEmail=false`，再停用 `PUT /admin/users/<external_id>/status {"isActive":false}`；沿用共用 fixture／既有帳號時不停用或重設他人資料。刪掉本次建立的實踐等排程來源並回讀；清不掉的用明顯測試命名並在 comment 標明。
   - **改到共用資料要還原**：冒煙時改了共用的場次、模板、組織或 fixture（改名稱、加項目、改設定），先記下原值，測完改回並回讀；改不回去就在 comment 寫明改了什麼、原值是什麼。共用 dev 資料被改名或多出東西，是 PM 驗收受阻的第二大原因（#344 場次被改名、#216 多出模板、#332 fixture 少了第 5 天的資源）。
   - **每一筆都記進冒煙留言的「測試資料」表**（第 4 步）：建立了什麼、改了什麼、怎麼處理、回讀結果。沒建立也沒改就寫一行「未建立或改動資料」，不能空著。
4. **回寫**：在對應 issue comment 追加「dev 冒煙」表：

```markdown
## 🔥 dev 冒煙（<環境>，revision <sha>，<日期>）
| ID | 旅程 | 類型 | 實際 | 證據 |
|---|---|---|---|---|
| J-01 | 建立場次 | 正常 | ✅ 201 | <截圖／curl 輸出連結> |
| J-03 | 建立場次 | 錯誤路徑 | ✅ 409 訊息可見 | ... |

### 測試資料
| 資料 | ID／網址 | 建立或改動 | 處理 | 回讀 |
|---|---|---|---|---|
| 實踐 | <id> | 建立 | 刪除 | ✅ 404 |
| 場次 900001 名稱 | <網址> | 改動（原值「驗收共同挑戰」） | 改回原值 | ✅ 名稱已還原 |
```

   全部 ✅ 只代表 AI 冒煙通過，docs/product 標「dev 冒煙通過，待 PM 驗收」；PM 驗收通過後才標「已驗收」（見 §2.6）。任一 ❌ → 走 `report-bug` 開卡、comment 標「已合併，dev 冒煙未過」，中央 Issue 不標 Done。僅工具、登入、環境或 installer 前提不足時記「未冒煙／受阻：<原因>」，不算行為 FAIL 或可用：初次交驗前留 Review 並列出待排除前提；已在 Acceptance 則依 §2.6 留 Acceptance、掛 `acceptance:blocked`。

4a. **交接可執行性檢查（移 Acceptance 前必做）**：依[共用驗證配方](../../docs/verification-recipe.md)固定每條原步驟／AC的環境、帳號、資料、觀察、證據與收尾。先把最終交接草稿另存並跑最新 `acceptance-lint` 至exit0，固定digest後，以**指定PM測試帳號、相同角色、相同資料**逐步實跑全部網頁步驟；工程可用dev-login mode=user，但不碰Google憑證、不代表正式PM驗收。
   - 依[可重複驗收](../../docs/repeatable-acceptance.md)安排分支、消耗順序、手機尺寸與實跑過的重建方法；純唯讀不要求重設腳本。不能只看名稱當資料前提成立。
   - 執行[帳號與情境前置檢查](references/acceptance-actor-preflight.md)，核對指定external ID、email、完整角色集合與適用組織／場次；owner／coach需另附權限實跑。實踐資源沿用[acceptance-preflight](references/acceptance-preflight.md)；其餘保存真實唯讀報告，沒有adapter不填假的PASS。
   - 同帳號重播通過後跑[盲測重播](references/blind-replay.md)：另開一個只拿到交接稿的獨立 session 照字面操作，`acceptance-blind-replay.ts check` exit 0 才往下。任一步缺資料、帳號不符、PM 工具做不到或看不懂，就先修交接稿或資料並重跑，不發交接留言。無法開獨立 session 時記「盲測未執行」，不由寫稿的 session 代填通過。
   - 重播後還原並回讀PM起點，**保留至PM驗完**，附期限及已驗證重建方式。還原回讀後重新審查必要值與基準，保存綁定同版草稿／baseline 的 lifecycle 證據，確認已知時間轉移不會在 [handoff, expires_at) 內破壞起點；發布前必跑最新 checker preflight。工程證據需含凍結契約、同帳號逐步UI、還原後前提與保留證據；既有closeout驗綁定，不能替代操作。前提不足就記受影響項；初次交驗留Review，不把待準備資料當PM待辦。

5. **回寫 Planning board 並交給 PM**（中央卡在 board 上時必做，這是卡片離開 `Review` 的唯一路徑）：

   ```bash
   # 全部 ✅ 且卡片沒有 `acceptance:engineering`：移 Acceptance，並自動 assign PM（PM_LOGIN）＋回讀；此行僅示意分流，PM 卡實際執行必須用下方 preflight 發布鏈，不單獨執行；不移 Done、不關 issue
   pnpm -s tsx bin/pipeline/board.ts set <n> accept
   # 全部 ✅ 且卡片有 `acceptance:engineering`：不進 Acceptance。先發冒煙結果留言（標題「工程驗收通過」，附冒煙表與驗證報告），再關 issue，內建 workflow 會移 Done
   gh issue close <n> --repo daodaoedu/daodao --reason completed
   # 實際操作已觀察到違反 AC 的 ❌：退回；僅環境／installer 前提受阻不執行此行
   pnpm -s tsx bin/pipeline/board.ts set <n> needfix
   ```

   依下方單一發布鏈先在中央 issue 發交接留言，再移 Acceptance 並立刻回讀（[issue-status-comment.md](../../templates/issue-status-comment.md) 的「交給 PM 驗收」段）：第一行隱藏標記 `<!-- daodao:acceptance-request -->`（PM 的 [test-acceptance](../test-acceptance/SKILL.md) 靠它找規格）、`@peggy1213-create`、測試網址（直接點進對應頁面）、白話驗收步驟、對照的 AC、工程證據、驗證報告連結、已知限制、驗完收尾（驗收建立的資料怎麼處理），以及「通過請關 issue；退回請留言哪條 AC 沒過並移 Need Fix」。沒發交接留言等於 PM 不知道輪到他。

   **驗收步驟只寫 PM 在畫面上做得到、看得到的操作與預期**。冒煙表裡的 API 送出內容／回讀、regression test、CI、log 改寫成「工程證據（已驗，PM 不需重做）」區塊並附連結，不要搬進 PM 步驟；只能用 API 或測試驗的 AC 標工程驗收項，不列入 PM 步驟。驗收契約「必須證據」欄寫了 API 回讀或測試時，「對照的 AC」要寫明由工程提供、PM 依畫面判定（#370、#358 的 PM 照契約去要 PUT body、GET 回讀與 regression test 輸出，判 BLOCKED 退回）。手機步驟必須逐條寫明寬×高 CSS px；來源未指定時工程以 390×844 CSS px 實跑後補入，詳見 [尺寸與最新 gate](../../docs/repeatable-acceptance.md#尺寸與視覺比對)。留言先寫成檔案，發布前必跑最新 `origin/main` 的檢查（不能只跑共享 root 的舊版本；fetch 失敗不交驗）：

   先依 [原始 AC 覆蓋檢查](../test-acceptance/references/ac-coverage.md) 產生並審閱逐 Required AC coverage JSON，與同版交接稿一起檢查。partial 只能交局部驗收，不得要求整卡 PASS／關閉；不要用 text-only 取代這一步。

   下面是人工執行的 command recipe，不代表已安裝或保證觸發的 hook。先把 `TASK` 設為 task 絕對路徑，收據及所有本機證據已備妥；所有 `<…>` 換成真實值。下列單一 `set -e` 子 shell 不可拆開跳過 preflight；fetch／checkout 失敗不回退舊 checker。最新 lint 仍須與凍結草稿一致，不能以此次重跑改寫原本早於 UI 重播的 lint 時間。

   ```bash
   # 在 daodao root 執行；留言檔放 repo 外的暫存位置
   (
   set -e
   git fetch origin main
   gate_sha=$(git rev-parse origin/main)
   gate_dir=$(mktemp -d /tmp/daodao-acceptance-gate.XXXXXX)
   printf 'gate_dir=%s gate_sha=%s\n' "$gate_dir" "$gate_sha"
   git worktree add --detach "$gate_dir" "$gate_sha"
   git -C "$gate_dir" rev-parse HEAD   # 保存確切 gate SHA 與執行時間
   pnpm -C "$gate_dir" install --ignore-workspace --frozen-lockfile
   pnpm -C "$gate_dir" -s exec tsx "$gate_dir/bin/pipeline/acceptance-lint.ts" <留言檔絕對路徑>.md --issue <n> --coverage <coverage絕對路徑>.json
   python3 "$gate_dir/plugin/hooks/check-post-merge-closeout.py" preflight --receipt "$TASK/post-merge-closeout.json" --draft <留言檔絕對路徑>.md --issue <n>
   # 只有 ready-to-handoff / exit 0 可執行以下發布及移卡
   gh issue comment <n> --repo daodaoedu/daodao --body-file <留言檔絕對路徑>.md
   pnpm -C "$gate_dir" -s exec tsx "$gate_dir/bin/pipeline/board.ts" set <n> accept --remove-label acceptance:blocked
   # 保存 gate_dir／gate_sha；保留 worktree 給下一階段回讀與 postcheck
   )
   ```

   發布鏈成功後，操作員使用同一 pinned worktree 接續回讀實際 comment 內容／URL、board Acceptance、issue OPEN、checker 實際選取的 PM_LOGIN 指派（優先 task 父層的 `types.ts`，找不到才使用 pinned worktree 設定）與 blocked label 已移除，保存原始輸出與 observed_at。可用 `gh issue view <n> --repo daodaoedu/daodao --json state,assignees,labels,comments` 回讀 issue，board 依既有 board 工具另行回讀。審閱後建立 task-relative、SHA256 綁定的 handoff JSON，更新 receipt.handoff；**只有真實遠端回讀全部成立後**，才把 receipt.state 設為 handed-off。這是實際操作員要完成的動作，不能以文件範例或虛構 PASS 代替。

   `gate_dir` 在子 shell 內建立：先從執行紀錄取回其真實絕對路徑（發布鏈需保存此路徑），在後續 shell 設為該值，再執行：

   ```bash
   (
   set -e
   python3 "$gate_dir/plugin/hooks/check-post-merge-closeout.py" check --receipt "$TASK/post-merge-closeout.json"
   git worktree remove "$gate_dir"
   )
   ```

   preflight 是不需遠端 handoff 的本機檢查，只容許 version 2；`--draft` 必須與收據凍結稿 digest 相同，`--issue` 必須與收據中央卡一致，且後續留言與移卡沿用相同參數。通過代表 ready-to-handoff；仍需上面的實際發布、回讀與 check 才能完成工程交接。worktree 保留至 postcheck 成功；中途失敗保留它及成功操作證據，只補失敗步驟，不重發已成功留言。

   `Need Fix` 的卡由下一次 `/develop` start 移回 `In Progress`。跨 repo 中央卡只有在**所有** repo 的 PR 都 merged 且冒煙通過時才移 Acceptance；部分 merged 留 Review 並在 comment 寫明剩哪些。

   **母卡**（有 GitHub sub-issues）：子卡還有沒關的（含 bug 子卡），母卡冒煙通過也**留在 Review**，comment 寫明等哪幾張子卡；子卡全關後再跑一次本步驟交 PM，交接留言的驗收步驟寫「整體走一遍」而不是重驗各子卡 AC。規則見 [move-board-card](../move-board-card/SKILL.md) 的「母卡與子卡」。

## 2.6 PM 驗收之後

- **通過**：PM 關 issue → 內建 `Item closed → Done` 自動移卡。之後收尾：拔 `human-driving`（`board.ts audit` 會列「Done 仍掛 human-driving」提醒）、docs/product 狀態改「已驗收」並附 PM 關 issue 的記錄。
- **退回**：PM 留言哪條 AC 沒過並移 `Need Fix`（或請工程師代移 `set <n> needfix`）。退回理由對應不到任何 AC 時，代表 AC 寫得不清楚：先跟 PM 補齊 AC，再修。
- **受阻／新增要求不是退回**：PM 測不了 → 卡留 Acceptance、掛 `acceptance:blocked`，工程排除後拔 label 並 @PM 重驗；驗收當下的新要求或通過後改文案 → 另開卡（相關：#n），原卡依原 AC 判定。分流表見 [move-board-card「Need Fix 只收 AC 失敗」](../move-board-card/SKILL.md)。
- **處理 BLOCKED 先查證，再重跑**：先依[退回接手與收尾核對](../../docs/verification-recipe.md#退回接手與收尾核對)核完全部原步驟、最新 PM 補記與未完成分支；後續只修其中一項不能回報整卡已排除。逐項記錄 PM 所述前提、目前資料／權限／網頁的實際觀察與時間。任一必要前提不滿足就足以受阻，不因其他描述不準確而否定 BLOCKED；目前狀態不能證明歷史狀態。先分出資料不足、角色／權限不足、環境問題與已觀察到的 AC 失敗，再修正對應原因。補好資料或 API PASS 只能寫「前置資料已補齊」；必須用同一 PM 帳號、指定資料重跑原受阻步驟及依賴步驟，還原後再次驗前置條件，才能寫「阻擋已排除」、依既有授權移除 blocked 標籤並重新請驗收。不能重跑時保留受阻，不要求 PM 反覆代查。

## 3. 更新適用文件與歸檔

1. 在可存取的 daodao `docs/product` 找對應需求與 roadmap，按證據更新「已合併／已測試／已部署／已驗收」等適用狀態，附日期與 PR／run／驗收來源；沒有部署證據不寫已上線。
2. OpenSpec 已於 2026-09-20 退役（舊 change 封存於 `docs/archive/openspec/`，不再歸檔）；用現有開發文件與 Issue 驗收契約記錄完成與剩餘事項。
3. 結構、入口或 build 流程有變更時更新適用 codebase-map；服務依賴／schema 流程有變更時，先查 canonical system-map 與實際同步機制，再同步可確認的副本，不假定固定有六份。
4. 相關 repo／文件不可存取時留下具體路徑、建議修訂與限制；不宣稱跨 repo 已同步。不相關項目標為不適用。

## 3.5 本輪復盤與防線回流

每輪收尾都先按共用流程做復盤；無事故時記有效防線、未驗證限制與是否有改善項。當 dev 冒煙失敗、同項 verify 反覆失敗、PM 退回／受阻或 bug 已漏到目標環境時，在 cleanup 前使用 [prevent-repeat-failures](../prevent-repeat-failures/SKILL.md) 整理原始證據；需求／設計時已知的風險也可由該 skill 選擇較早的防線，不必等驗收失敗。

產出「原因 → 預防 → 攔截點 → 驗證 → 實際狀態」紀錄，先查現有機制，區分執行漏掉、版本落後與機制缺口。需要新工具的候選放 `notes/issue-drafts/`；判斷項回既有 skill，已覆蓋或一次性事件記不採用理由。所有後續實作與發布依本輪既有授權；只有提案授權時不自動開卡或改共用規則，已明確授權的本機改善不重問。

§4 報告列已完成防線及仍待驗證的接入／啟用；此回顧不取代原產品的交接、PM驗收或完成條件。

## 4. AI 自審後交人審閱

對 §0 註冊的 PM 任務，最後回覆前必須執行：

```bash
python3 plugin/hooks/check-post-merge-closeout.py check \
  --receipt "$TASK/post-merge-closeout.json"
```

- `handed-off`／exit 0：合併、部署、冒煙、同帳號逐步重播、還原後前置檢查、資料保留、交接 lint 及留言／Acceptance 遠端回讀齊全，才算本輪工程交付結束。正式 PM 驗收仍未完成，不關卡。
- `incomplete`／exit 1：繼續完成列出的可做工作，不用「先留 Review，之後再做」代替本輪收尾。不得新增一則自填 PASS 表就算修復，來源證據須保留並自審。
- `blocked`／exit 3：仍是未完成。保存外部失敗證據、已查路徑、無法自行排除的原因、恢復條件及下一步，清楚回報受阻；可先處理不依賴阻擋的工作，不無限重試。環境恢復後續用原收據，重做受影響步驟，不能沿用舊 blocked 當放行理由。

Stop 入口只檢查明確綁定的本 session／task，放在 Git clean 判斷之前，不掃描其他任務。只有確認客戶端已信任且實際觸發 hook，才能宣稱自動攔截；手動 CLI／hook 測試只證明該入口的行為。

- 檢查文件間狀態一致性、來源連結、FR／TP 對應、未完成項目及 diff；按變更執行適用文件檢查。
- 報告每項「已完成／未驗證／待決策／不適用」、實際修改文件及證據。人只需審閱修訂與產品／發布決策，不必重新手動搜尋合併證據。
- 報告第一行寫明「已合併／已部署／dev 冒煙通過」三個事實各自的狀態；三者不齊不寫「功能完成」。
- 本機文件修訂不等於 commit、push、部署或關閉 Issue。這些動作依既有明確授權及目標 repo 流程進行；不因 PR merged 自動發布或 merge 其他 PR。Board 回寫與交接留言（§2.5 第 5 步）是本 skill 的標準輸出，不另外要授權，但只依冒煙結果移卡；本 skill 不移 Done，也不關中央 issue（那是 PM 驗收通過的動作）；例外是 `acceptance:engineering` 的卡冒煙全部 ✅ 時，依 §2.5 第 5 步留證據後關 issue。
- 遠端動作如已授權，執行後讀回確認；部分失敗保留成功項目與待處理項目，避免重複操作。


## 退回後重新交接（#471 防漏移卡）

首次交接與重新請驗收共用完成條件。PM 卡完成修復／前置排除後，重新核對受影響 AC、指定帳號、資料還原、入口及手機 viewport；更新草稿並跑 acceptance-lint，重播與證據規則沿用 verify-deploy。PM 已判 PASS 且這輪改動沒碰到的 AC，可依[覆蓋檢查的沿用條件](../test-acceptance/references/ac-coverage.md)逐條聲明，先重跑並留工程證據，交接稿列出沿用的 AC 編號；改動有碰到或說不出理由的，排進 PM 步驟重驗。發布重新請驗收留言後，執行 `pnpm -s tsx bin/pipeline/board.ts set <n> accept`，已排除受阻時一併使用 `--remove-label acceptance:blocked`。最後回讀最新留言 URL、Acceptance、issue OPEN、PM_LOGIN 指派及受阻 label 已移除，保存至 task 收尾證據，全部成立才可報「已重新交 PM」。發布成功但移卡失敗時保存 URL，標交接未完成，回讀後只補失敗步驟，不重發留言。

驗收前置受阻留 Acceptance 並掛 acceptance:blocked，僅 AC 失敗進 Need Fix。audit 發現新請驗收留言晚於移進 Need Fix 且沒有更晚 FAIL／BLOCKED 時，立即報狀態矛盾，不等待 24 小時；只提醒查核，不自動移卡。較新的失敗或受阻不得被舊請驗收留言覆蓋。

這項流程工具本身走工程驗收；不因它檢查 PM 產品卡而要求 PM 驗收流程工具。
