# Phase 3: verify — 瀏覽器驗證（總驗收）

每個任務都須完成本階段適用的驗證、矩陣與證據，Status 達 `verified` 才進 finish。UI 變更需瀏覽器／版面檢查；純後端可用 curl／整合測試取代無關的畫面步驟，但仍要完成核心旅程、讀取權限聲明，以及適用的角色／fixture／真實 DB 證據，不能直跳 finish。瀏覽器操作細節見 [browser-verify.md](../browser-verify.md)。

### 行動版互動與資訊層級

任務涉及行動版或響應式介面時，除了必做的 390／1024／1440 版面探針，也要在驗收條件或原型指定的 viewport 用瀏覽器實際操作。探針只能發現溢出，不能證明頁面好不好用。來源沒有指定手機寬度時，可用 390 CSS px 做探索性檢視，並註明這是探索結果，不要擅自新增產品 AC。

- 長頁面要實際捲動，確認主要導覽仍找得到、sticky 區塊不會蓋住內容；相關時檢查它與全域 header 的間距、目前選取狀態、標籤是否被截斷，以及超出畫面的頁籤能否被發現和操作。
- 在目標寬度檢視密集儀表板與表格。若符合使用情境，讓辨識資料所需的欄位（例如參與者姓名）在橫向捲動時仍可見；確認固定欄背景不透明且與列底色一致，欄寬控制在窄畫面仍可操作。橫向捲動使任務難以理解時，和使用者評估精簡卡片或明細呈現，不預設表格是唯一解法。
- 讓篩選條件及實際套用的日期／場次範圍容易在結果附近找到。觸控畫面上的圖表日期、期間與摘要要能直接理解；必要日期或說明不能只靠 hover 才能看到。
- 檢查編輯、管理與更多操作在手機上的位置和可觸及性。編輯流程要確認儲存狀態反映實際資料變更，而不是選單或搜尋等暫時 UI 狀態；內容未變時停用、真正修改後啟用、成功儲存後再停用。切換分頁應保留未儲存內容；離開並丟棄內容前才提醒。
- 新增資料後確認使用者容易找到它並接著完成設定。區分草稿預覽與可用連結／操作；只有產品實際尚不支援的動作才停用。
- 將驗收不符與額外 UX 建議分開。只有範圍內的需求不符會阻擋驗證；AC 以外的可用性改善列為審閱建議，交由人決定是否擴大產品範圍。

驗證途中掉登入、量到被導走的頁面、toast 截不到、寄信或 DB 驗證卡住時，先查 [gotchas.md](../gotchas.md)「開發與瀏覽器驗證」，並完成 [browser-verify.md §1b](../browser-verify.md#1b-判定環境受阻前) 的既有帳號、fixture 與本機環境查核。單一路徑失敗不能判整個環境不可驗，先沿可用且獲授權的路徑補驗，不直接請使用者豁免或建議改開 Draft。

與 dev 階段 phase 級快篩的分工：快篩只看「這個 phase 的改動有沒有壞」；verify 是**對完整驗收清單（PRD／既有 FRD 的 Test Points）的總驗收**，含跨 phase 整合、回歸、無障礙與窄螢幕——快篩過了不能跳過 verify。

準備、逐項觀察、證據與資料生命週期沿用[共用驗證配方](../../../../../plugin/docs/verification-recipe.md)；本階段仍負責完整AC、工程矩陣／報告及`verified`閘門，不使用正式PM的登入或發布政策。

產品Web的實際操作沿用 [verify-product](../../../verify-product/SKILL.md) 的app級入口與既有feature map。可用driver先列出再執行；沒有recipe就記缺口。後端整合、worker／SMTP證據與使用者旅程分開，背景事件不捏HTTP碼；格式gate通過不是實跑證明。

1. **起 dev server 並做環境檢查** — 在任務資料夾的 worktree 內起，套用 task.md 的 Port offset，接著照 [browser-verify.md §1a](../browser-verify.md) 逐項確認環境。之後任何一次驅動失敗或結果怪異（掉登入、量到舊頁），先重做 §1a，再判斷是不是產品問題
2. **逐 phase 驗收** — 從 task.md 的 phases + 已確認的驗收契約展開檢查清單，用瀏覽器實際走過每一條：
   - 瀏覽器與 POC 入口依 [browser-verify.md §3](../browser-verify.md#3-工具選擇) 查完整 callable inventory 並實際操作、fallback；fetch 外殼或單一路徑失敗不能直接請求 POC 豁免。依該節留下受阻證據後仍不可驗時記錄未完成，不以靜態檢查替代瀏覽器通過。
   - 對照 task.md 連結的 POC / Figma 設計稿比對版面
   - **POC 並排比對**（`$TASK/poc/` 有可互動的 HTML 原型時必做——`.dc.html`，或 `index.html + support.js` 這種從 prototype 分支抽出的 Claude Design 原型都算；只有 Figma 或純截圖才跳過）：起 POC 靜態 server、並排截圖、**用 getComputedStyle 量測產出差異表**，見 [poc-compare.md](../poc-compare.md)。行為驗收（Test Points）通過 ≠ 視覺對齊，兩者都要做完才能進 finish。三條硬規則：
     1. probe 表必須涵蓋 [poc-probe-checklist](../poc-probe-checklist.md) 的全部類別（遮罩、按鈕各變體、modal 高度／捲動、input、表格、膠囊…），不能只挑「骨架」量
     2. 量完**逐組並排截圖用眼睛看一遍**（用可用的圖片檢視工具），把肉眼可見但 probe 沒抓到的差異補進差異表——#189 的遮罩深淺、ghost vs 外框鈕、modal 內捲，都是 probe 表漏掉、截圖一眼就看得出的
     3. 差異表裡沒有「設計系統」這個免死金牌：每一條 ❌ 不是修掉，就是列進「### POC 差異決策」附上差異證據、建議與影響交使用者審核；用當前可用提問工具或直接提問；使用者確認後在 task.md 寫一行 `POC 差異決策已確認`（發 PR 閘門會檢查）。比對設定跑過一次就凍結，改動要留紀錄（見 [poc-compare.md](../poc-compare.md)「比對設定跑過一次就凍結」）。「用 @daodao/ui 元件」與「尺寸／顏色對齊原型」不衝突——元件照用，數值用 className 對齊
   - **登入牆不是證據、也不是跳過理由**：導頁後落在 `/auth/*` 的截圖等於這頁沒驗過（#166 的 `verify-bug-report.png` 就是登入頁）。需要登入的頁面走 [browser-verify.md §3a](../browser-verify.md) 的 dev-login 配方；task.md 不得留「需要手動驗證（需登入）」清單發 PR——每項不是驗掉，就是使用者明確豁免並記「（豁免：<原因>）」，發 PR 閘門 `pr-verify-unchecked` 會檢查
   - **版面探針**（UI repo 必做，發 PR 閘門 `pr-layout-probe-missing` 會檢查）：對任務碰到的每條 route，在 390／1024／1440 三個寬度跑 `references/layout-probe.mjs`，量被導離目標頁（目標頁本身在 `/auth/` 底下的不算）、`scrollWidth > innerWidth` 橫向溢出、`main` 內未被 overflow 裁切的出界元素；產出的「### 版面探針」表貼進 task.md「## 驗證」底下，有 ❌ 先修再重跑。**這一步是 #233 的直接對策：settings 十五頁 `w-screen` 疊在 `md:pl-[132px]` 上、每頁多 132px，肉眼看截圖六個月沒人發現，一行 `scrollWidth` 就抓到。** diff 沒碰任何頁面／版面時寫一行 `版面探針不適用：<具體原因>`
   - **版面 rect 對照**（零視覺差異的 refactor 必做）：抽共用元件／換 className／搬 DOM 時，layout-probe 只證明「沒有溢出」，不證明「版面沒變」。讀 dev 階段存的 `$TASK/evidence/rect-before.json`，用 `references/rect-probe.mjs` 量改後、`rect-diff.py` 比對 rect 與 computedStyle；沒有改前基準時到 `origin/dev` 的 worktree 補量，並在 task.md 寫明是事後補量（見 [browser-verify.md §4b](../browser-verify.md)），差異表貼進 task.md。#240 抽 `PageShell` 就是這樣證明 15 頁 45 組零差異的
3. **核心旅程矩陣**（寫入，或涉及權限／隱私／資料範圍的讀取都必做）— 先依 [journey-matrix.md「從 AC 動作展開路徑」](../journey-matrix.md#從-ac-動作展開路徑寫矩陣前先做) 把 AC 動詞展開成所有實際觸發方式並標測過／未測，再依同檔列出正常與錯誤路徑，記錄實際 HTTP 狀態碼與資料斷言。寫入須驗 server 拒絕、畫面訊息與輸入保留；讀取須從入口走到下游，並依 [read-access-verification.md](../read-access-verification.md) 填角色矩陣、固定資料、真實 DB／快取撤權／期限邊界的適用證據。每個任務填讀取權限適用聲明；兩類行為都不涉及才可宣告核心旅程不適用。FE／BE 規則來源仍寫 `檔案:行號`，不以畫面或 mock 通過取代真正行為。
4. **留證據** — `fix` 任務重跑 dev 階段的重現步驟，修正後輸出存成 `$TASK/evidence/repro-after.txt`，並補一列鄰近輸入、角色或入口的錯誤路徑；每個檢查點截圖存到 `$TASK/evidence/`，命名 `<phase>-<checkpoint>.png`；旅程列命名 `verify-jNN.png`
5. **記錄結果** — task.md 新增「驗證」區塊：檢查清單 + 通過/失敗 + 截圖檔名 + 核心旅程矩陣。同版完整結果、版本漂移與逐項證據依共用配方處理；較晚的真實互動失敗不能被早期空資料通過取代。讀取權限適用時保留同一組 fixture ID、實際登入角色與各 repo ref；mock、真實資料庫、部署後操作的結果分列。若包含原生 App 驗收，先確認可安裝的測試 build、裝置與對應版本；OTA 發布成功或 Expo web 通過不等於實機可驗收。
6. **異常歸因與失敗處理** — 發現問題先依 [browser-verify.md 驗證迴圈](../browser-verify.md#4-驗證迴圈) 做同情境原版／新版實測，保存版本與證據並分類「本次新增／原版已存在／無法確定」。既有問題仍記失敗與影響，不擅自擴大本卡範圍，也不因此宣稱檢查全綠；未確定先補查。修復後重驗該項（同一項失敗 2 次，先照 [dev.md](dev.md)「連續執行原則」寫出共同假設並驗證，停止重複相同嘗試；整理已查核原因、證據與阻塞，能繼續查明的技術問題由 AI 調查，不要交人猜根因或無限重試）。
7. **產出 Google 文件驗證報告**（必做）— 把「驗證」區塊 + 核心旅程矩陣 + evidence/ 截圖整理成一份 Google 文件（截圖嵌圖，不是留在本機資料夾），連結記進 task.md「驗證」區塊第一行；操作細節與一次性 rclone 設定見 [verify-report.md](../verify-report.md)。資安任務（認證、權限、secrets、注入、XSS／CSRF、個資、基礎設施強化等描述未修漏洞的報告）必須用 `--private` 上傳，連結只依 verify-report.md 的私人報告規則提供。宣告「核心旅程不適用」也要做這步；只有單一畫面的小改動（文案、間距、顏色）可改為在 PR 描述貼前後截圖，報告上傳失敗時要停下交接，不可以用「不適用」帶過
8. 全部通過 → task.md Status → `verified`，進入 finish。「全部」包含：「## 驗證」沒有任何 `- [ ]` 未勾項目、沒有「需要手動驗證」清單、「### 版面探針」全 ✅。Status 與摘要必須依完整最新結果推導；不得先改 Status、移走失敗表／未驗項目或只保留通過子集，讓閘門看似通過。明確受阻就保留未完成，附環境查核與仍缺的證據，不把 blocker 自動轉為豁免。
9. **發 PR 前先預演閘門**：照 [finish.md](finish.md) 第 8 步的範本先寫好 `$TASK/notes/pr-body-<repo>.md`，再跑

   ```bash
   bash "$ROOT/plugin/hooks/pre-pr-gate-preview.sh" "$TASK" <repo>
   ```

   它一次列出開 PR 時 pre-pr-gate 閘門 1–8 會擋下的所有缺漏（真的發 PR 時只看得到第一個），不寫 gate ledger。exit 2 就照訊息補完再跑，直到 ✅ 才進 finish。gate ledger 裡 133 次擋下（缺驗證證據 64、缺核心旅程矩陣 41、Status 沒到 verified 28）都是開 PR 當下才發現；多個 repo 的任務每個 repo 各跑一次

---

**完成條件**：上面第 8 步的「全部通過」成立，`task.md` Status 已改成 `verified`，第 9 步的閘門預演 ✅。

達成後才讀 [finish.md](finish.md) 發 PR。
