# Phase 1: start — 建立任務

### 1.1 收集素材

0. **先用一句話重述這次要做什麼**（參考 pstack in-your-own-words）：對象是誰（哪種使用者、從哪個入口）、在哪裡（repo、頁面、dev／本機）、交付物是什麼（畫面改動、API、文件，或只要草稿），以及怎樣算完成。寫在 task.md 最上面。讀完 issue 與素材後如果發現重述跟 issue 或使用者的描述對不上，先問一個問題釐清再開工，不要照自己的理解做下去
1. `gh issue view <n>` 讀 issue（中央 issue 在 daodaoedu/daodao，鏡像 issue 在 sub-repo）。**只在子卡或獨立卡上開工**：issue 底下有 sub-issues（是母卡）時不在母卡上開發，改挑或依 AC 先拆子卡（[GitHub Issue 管理規範 §4](../../../../../docs/automation/github-issue-management.md#4-母卡子卡pr-與相依關係)）
2. 收集使用者提供的 PRD／既有 FRD（`docs/product/`）、Issue 留言、POC/Figma/Drive 或分支連結；**POC 是 Google Drive 資料夾連結時，下載到本機**（見 [poc-download.md](../poc-download.md)），verify 階段才有東西可以直接開來比對，不用每次現開 Drive
3. **判定涉及哪些 repo** — 依 [repo-detection.md](../repo-detection.md)：逐條需求分類（純 UI / API 行為 / 資料欄位）→ grep 程式碼查證（DTO 驗證、schema 欄位）→ 每個 repo 附依據寫進 task.md；`repo:*` label 只當參考，查證結果為準。涉及讀取權限、隱私或篩選時，從使用者入口追到列表、詳情與下游資料的實際 service，記錄各自的 ACL／查詢與 cache，不按原 issue 的 repo label 截斷調查。依 [read-access-verification.md](../read-access-verification.md) 預先選定角色與固定資料，沿用已確認的可見性規則，不自行新增產品權限。
4. 決定命名：
   - **任務資料夾**：`<issue#>-<slug>`（例：`150-home-layout`）— 帶編號方便查找
   - **branch**：`feat/<語意化 slug>`（例：`feat/home-layout-sidebar`）— 用 kebab-case 描述「做了什麼」，不放 issue 編號；issue 關聯記在 task.md 與 PR body 的 `Refs daodaoedu/daodao#<n>`（不用 Closes／Fixes／Resolves，見 [finish.md](finish.md)）。fix 用 `fix/`、refactor 用 `refactor/`

### 1.1a 防撞檢查（建 worktree 前必做）

1. **人工開工標記 + board 移 In Progress**：任務對應中央卡（daodaoedu/daodao）時，建 worktree 前執行：

   ```bash
   pnpm -s tsx bin/pipeline/board.ts set <n> wip --add-label human-driving
   ```

   一行同時把 Planning board 卡片移到 `In Progress`（不在 board 會先加入）、掛 `human-driving` label，並回讀確認。從 `Need Fix`（dev 冒煙失敗或 PM 驗收退回）接手的卡同樣用這行；PM 退回的先讀他留言指出哪條 AC 沒過。
   - 自動派工 Routine A／B 已於 2026-09-20 退役（#241），`human-driving` 現在只用來在 board 上辨識「有人在做」，不再是防派工閘門
   - 不要手動 `gh project item-edit`：board 的七欄語意與 option id 統一放在 `bin/pipeline/types.ts`，見 [move-board-card](../../../move-board-card/SKILL.md)
   - 不要跟 `human-coding` 混淆：那是 Routine B 時代 sub-repo 鏡像 issue 的移交標記，已不再使用
2. **跟其他任務防撞**：對每個目標 repo 檢查 in-flight 工作：
   - `git worktree list`（在 `projects/<repo>` 內）→ 已有任務在做同一個 repo 時，比對雙方 scope 是否碰同一片檔案
   - `gh pr list --repo daodaoedu/<repo> --base dev --state open` → 有 open PR 改到同區域時，在 task.md 備註標注，實作時避開或先等它 merge
3. 發現高重疊 → 停下來問使用者：等待、換順序做、還是接受 conflict 風險
4. **這張 issue 已經有 PR（常見是 PM 的 POC PR）→ 預設沿用**：對每個目標 repo 查 `gh pr list --repo daodaoedu/<repo> --state open --search "<n> in:body" --json number,title,author,baseRefName,headRefName,isCrossRepository,body`，再對照 issue 留言與使用者給的分支連結。只認 body 有 `daodaoedu/daodao#<n>`／`issues/<n>`，或使用者、issue 留言明確指向的 PR；只是內文提到 `#<n>` 的其他 PR 不算。符合且是同 repo（`isCrossRepository=false`）的 open PR 時，1.3 改掛那條分支、在上面接著 commit，finish 時更新這個 PR，不另開新 PR；分支名稱沿用原本的，不改成 `feat/<slug>`，task.md 記下沿用的 PR 與原本的 head SHA。
   - PR 作者不是 PM（`peggy1213-create`）也不是使用者本人時，先問使用者能不能在對方分支上接著 commit。
   - 只在下列情況改開新 PR：base 不是該 repo 的整合分支（`dev`；daodao-worker、daodao-infra 是 `main`）、與整合分支衝突大到要整個重寫、PR 是 fork 來的且不能 push，或 PR 作者／使用者要求保留 POC 對照。理由寫進 task.md。
   - 改開新 PR 時，新 PR merge 後在原 PR 留言附上取代它的 PR 連結並關閉（2026-12-02 一次清了 7 個被取代、卻沒人關的 POC PR）。

### 1.2 選擇隔離模式

**預設 worktree**。以下情況改用完整 clone（見 [clone-mode.md](../clone-mode.md)）：
- 任務會改 docker-compose / port 配置 / 本地 DB 初始化
- 長期 prototype（活得比一般 feature branch 久）
- 需要與另一個任務**同時跑 dev server**（撞 port）

### 1.3 建立 worktree

對每個涉及的 repo：

```bash
ROOT=$(git rev-parse --show-toplevel)   # monorepo root
TASK="$ROOT/worktrees/<issue#>-<slug>"
mkdir -p "$TASK"

cd "$ROOT/projects/<repo>"
git fetch origin dev
git worktree add "$TASK/<repo>" -b feat/<slug> origin/dev
```

沿用既有 PR（見 1.1a 第 4 步）時改成掛那條分支，再把最新 dev merge 進來（不 rebase、不 force push，避免改寫作者已推的 commit；finish 同步時也一樣用 merge）：

```bash
git fetch origin dev <pr-branch>
git worktree add --track -b <pr-branch> "$TASK/<repo>" origin/<pr-branch>
git -C "$TASK/<repo>" merge origin/dev
```

本機已有同名分支時 `worktree add -b` 會失敗：先 `git worktree list` 確認沒有別的任務掛著它，再確認本機分支沒有 origin 以外的 commit（`git log origin/<pr-branch>..<pr-branch>` 為空），才改用 `git worktree add "$TASK/<repo>" <pr-branch>` 掛上並 `git -C "$TASK/<repo>" merge --ff-only origin/<pr-branch>`。

注意：
- 明確從 `origin/dev` 建立任務分支，不使用來源工作目錄的 `HEAD`（daodao-worker、daodao-infra 沒有 `dev`，上面的 `dev` 都換成 `main`）；有未合併任務依賴時，依「平行開發約定」指定依賴分支。
- `fetch` 與 `worktree add` 會更新共用 Git metadata，但不改動來源工作檔案、暫存區或目前分支。不得為了開工在 `projects/` 執行 `checkout`、`switch`、`pull`、`reset`、`stash`、`clean`，或安裝依賴、自動修復檔案。
- 每個 repo 一律用 `git worktree add` 建新的 checkout，不要複製舊任務資料夾來開新任務：複製出來的 `.git` 會跟舊任務共用同一份 metadata，之後移除任何一個都會弄壞另一個（見 [gotchas.md](../gotchas.md)「worktree 共用 metadata」）。
- `fetch` 失敗時先處理錯誤，不得默默改用可能過期的 `origin/dev`。
- 所有 repo 用**同一個 branch 名稱** `feat/<slug>`（fix 用 `fix/`）
- git 禁止同一 branch 掛兩個 worktree——若報錯代表該 issue 已有人在做，停下來確認
- 高風險 repo（`daodao-storage`、`daodao-infra`）依 pipeline 規範不自動開發，涉及時提醒使用者

### 1.3a 操作觀測試行（派工前）

需要寫入 trace 的新 macOS／Linux 任務，必須在第一次修改、產物生成與 subagent 派工**之前**啟動獨立 `record-agent-writes.py`。確認 task repo 乾淨，macOS 使用 repo 外 venv 安裝固定 watchdog 6.0.0；Linux 用 Python 標準函式庫及 libc，不需 watchdog，output／stop-file 放任務目錄、不可放 repo 內。等待 `trace.json.ready.json` 再進下一步；若 setup 已改 tracked 檔案才啟動，不能把 trace 說成全任務覆蓋。完整操作方式與限制見 daodao root 的 `docs/automation/agent-learning-loop.md`。collector 是輔助驗證，delivery gate 預設 off，不能為了補 trace 重寫舊 diff；UI／API 驗收仍依 Phase 3。Bash／Python／產物生成可由原生 watcher 觀測，不要求只用 Edit／Write。保持 collector 運行到測試與最終 commit 都完成，再建立 stop-file 並核對最終 HEAD。Linux repo 必須在 VM／container 本機檔案系統；NFS／Docker host-share 不適用。新增或搬移目錄可能有遞迴訂閱空窗，會標 partial，不能用掃描或重寫補成完整。

### 1.4 環境準備

worktree 不含 gitignored 檔案，需要補：

```bash
# 複製 env 檔（含子目錄 apps/*/）
cd "$ROOT/projects/<repo>"
find . -name ".env*" -not -path "*/node_modules/*" -maxdepth 3 | while read f; do
  mkdir -p "$TASK/<repo>/$(dirname "$f")" && cp "$f" "$TASK/<repo>/$f"
done

# 裝依賴（pnpm 共享 store，多為 hardlink，很快）
# repo 自己有 pnpm-workspace.yaml（daodao-f2e）→ 直接 pnpm install，用它自己的 workspace 與 catalog；
#   加 --ignore-workspace 會讓 catalog 失效，報 ERR_PNPM_CATALOG_ENTRY_NOT_FOUND_FOR_SPEC
# 其他 repo（daodao-server 等）→ 加 --ignore-workspace，否則 monorepo 根的 pnpm-workspace.yaml
#   會把它當成 workspace 成員而 no-op（「Done in 274ms」、沒有 node_modules）
# 裝完用 ls node_modules/.bin 確認真的有東西
cd "$TASK/<repo>"
if [ -f pnpm-workspace.yaml ]; then pnpm install; else pnpm install --ignore-workspace; fi
```

server 起不來、openapi 檔冒出大量 diff、連不到 `*.orb.local` 等環境問題，先查 [gotchas.md](../gotchas.md)「環境準備」。

### 1.5 產出驗收契約

從已確認的 PRD／既有 FRD 或 Issue 建立 task.md 的 `## 驗收契約`。沿用來源 FR／TP／AC ID，保留需求與驗收的對應；跨文件同名 ID 以文件識別碼區分，不為模板重新編號。每條需有可判定結果，技術驗證方法由 AI 查核後補上，不能把測試方法誤寫成產品已承諾的 API 或行為。

```markdown
## 驗收契約
- [ ] <來源文件識別碼>#TP-01（對應 FR-01）：<已確認的可驗收行為>
  - 驗證方式：<操作／測試與預期結果>
  - 證據：<執行後補連結；尚未執行時明記>
```

**bug 卡**（掛 `bug` 或由 report-bug 建立）：驗收契約第一條固定是 `REPRO-01`，寫三件事：正確的終態、壞掉的終態、分辨兩者的觀察值（狀態碼、欄位值或畫面文字）。dev 階段的重現與 verify 的修正後檢查都對照這一條。

沒有驗收條件時，先由 AI 起草候選條件、查核現況、自審補洞。由既有已確認條件展開驗證步驟不需重複確認；新增產品行為或取捨必須列為待確認，不得因「合理推導」自動成為已批准契約。**沒有已確認的驗收契約就不開工**；有局部待決事項時，只推進不依賴該決策的已確認範圍。

**提早檢查交驗工具相容性**：在實作前，用原始契約與原編號執行 [原始需求覆蓋檢查](../../../test-acceptance/references/ac-coverage.md) 的來源解析；尚無 PM 步驟時全部列為有原因的 pending，只檢查能否完整識別原始需求與驗收情境，不宣稱交驗或 closure-ready。來源表格、FR／TP 對應或來源讀取不受支援時，先記錄確切失敗與所需工具修正，不能重編 AC、刪條件或使用 text-only 充當完整覆蓋。已開發的卡仍須在交接前重新檢查最新來源與工具。

在 task.md 記錄來源版本／快照與查核的 repo、ref、HEAD、base／merge-base、dirty 狀態，這些由 AI 取得。參考 POC／分支與目標實作基準分開；mock 或靜態畫面不能當作正式功能證據。來源更新時保留原驗收基準，列出變更與影響，經必要產品決策確認後才更新契約。新需求統一 PRD，不另強制產出 FRD。

### 1.5a 資料形狀與設計理由（動到契約或狀態時才寫）

任務會新增或修改 API request／response、Zod validator、Prisma／storage schema、跨 repo 契約，或新增有狀態的流程（status、phase、多個 boolean）時，在 task.md「## 設計草圖」依序寫下，總長不超過一頁：

1. 呼叫端用法：f2e 怎麼呼叫（含 request／response 範例），或元件的 props 範例。先寫這段，型別從它推出來
2. 型別草圖：schema 或 model 的欄位、狀態 union、錯誤情況
3. 邊界：在哪一層 parse，哪裡以內信任型別
4. 一個被否決的形狀，附一行理由；沒有其他可行做法就寫「只有這個形狀可行，因為…」
5. 待人決定的開放問題

從 `Need Fix` 接手，或在既有功能上追加需求時，多回答一題：「如果這個需求一開始就存在，資料形狀會不會不同？」答案是會，就列出應該改的型別或 schema，以及這次做到哪裡；不要只加一個 if 分支或第二個 boolean。

草圖要對得到驗收契約的 ID，不需要人工簽核；裡面若出現新的產品行為，照 1.5 列為待確認。純樣式、純文案、單檔修正寫一行「設計草圖不適用：<原因>」。

### 1.6 寫 task.md

用 [task-template.md](../task-template.md) 模板寫 `$TASK/task.md`，把 issue、PRD／既有 FRD、POC／分支連結、repos、phases、**驗收契約**全部記進去。**之後任何 session 接手都從這個檔開始。**

start 完成後回報任務資料夾路徑與 task.md 摘要，然後**預設直接進入 Phase 2 開始實作，不要停下來建議使用者開新 session**。只有兩種情況才建議換 session 接手：使用者表明要平行開發（這個 session 要留著做別的 issue）、或本 session context 已經很重。換 session 前先照 [dev.md](dev.md)「連續執行原則」做 `wip:` commit 並更新接手點。

---

**完成條件**：每個涉及的 repo 都有 worktree 且依賴已裝好（`ls node_modules/.bin` 有東西）；`task.md` 已寫入，含已確認的驗收契約；有觸發 1.5a 時含設計草圖。

達成後讀 [dev.md](dev.md) 接著實作。
