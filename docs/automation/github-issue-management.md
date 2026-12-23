# GitHub Issue 管理規範

> **退役註記（2026-09-20）**：自動派工 Routine A／B（#241）與 merge 回寫 Routine C 皆已退役，board 狀態由各 skill 呼叫 `bin/pipeline/board.ts` 寫回；OpenSpec 已於 #237 退役。本文已改寫為人工管理現況：`auto`／`auto:*`／`needs-spec`／`dispatched` 等派工 labels 不再使用（保留不刪），`human-driving` 仍是人工開工標記。

> 日期：2026-09-12，2026-09-20 依 #241 更新。適用於一般需求、bug 與跨 repo 任務的人工管理；自動化落差另列於本文末。
> 遠端現況依 GitHub CLI 唯讀查詢：中央 repo labels、Planning #10 fields；程式依本機 `bin/pipeline/`。子 repo labels、既有卡片關聯未逐一驗證。本文件不會修改遠端設定。

搭配[共用開發流程](issue-to-acceptance-workflow.md)、[Bug 流程圖](development-workflow-diagrams.md)及[模板索引](../../plugin/templates/README.md)使用。本文集中定義 Issue 欄位、labels、狀態與關聯；驗收與額度規則沿用共用流程。

## 1. 開在哪裡、填哪些內容

| 工作 | 開卡位置與格式 |
|---|---|
| 使用者目標／跨 repo 需求 | `daodaoedu/daodao` 中央 Issue，使用[中央模板](../../plugin/templates/central-issue.md)並加入 [Planning #10](https://github.com/orgs/daodaoedu/projects/10) |
| 功能底下可單獨驗收的一塊（子卡） | `daodaoedu/daodao`，`gh issue create --parent <母卡>`，規則見 §4 |
| 單一 repo 的工程交接（選用） | 對應子 repo，使用[子任務模板](../../plugin/templates/subtask-issue.md)；只當交接筆記，**不掛 sub-issue 關係、不上 board**，body 用 `Refs daodaoedu/daodao#N` 指回中央卡 |
| Bug／CI 錯誤 | 依 [report-bug](../../plugin/skills/report-bug/SKILL.md)確認目標 repo、預覽並依授權發布；跨 repo 才按目標拆中央／子卡 |
| 同 repo 小任務 | 可直接以一張 Issue 關聯 PR，不為形式另拆子卡 |

一般開卡使用 [request-feature](../../plugin/skills/request-feature/SKILL.md)。查找既有相關卡片後再建立，避免重複。開卡預設 Todo；設定 Ready 需有對應授權（Ready 只是管理狀態，不會觸發任何自動化）。

開卡時填目標與範圍、責任 repo／負責人、可驗收 AC、相依任務及 Done 條件。需求缺項填「待確認：原因／責任人／下一步」，執行後才產生的 SHA、run、PR、報告填「尚未開始／尚未產生」。不要為了開卡捏造版本或證據。

Bug 另外填錯誤原文、預期與實際行為、重現步驟、發生環境與版本、相關檔案及已嘗試方案；修復 AC 涵蓋原情境與受影響行為。邏輯 bug 先用失敗的 regression test 重現，再修復；純 UI layout／CSS 以可重現操作和修復前後瀏覽器證據驗證。不放憑證或個資。

Ready 前凍結適用規格／AC 與 POC 基準，確認驗收者及執行授權。L/M 需定稿 PRD，S 可依共用流程使用 AC 快照；body 不再寫 `OpenSpec:` 行。

## 2. Labels：分類、範圍與執行控制

下列 labels 已在中央 repo 查到。發布到子 repo 前仍須查該 repo 的 labels；缺少時依開卡授權建立，不假設各 repo 已同步。

| Label | 設定規則 | 維護者／作用 |
|---|---|---|
| `bug` | Bug／CI 錯誤通報 | 開卡者；工作類型 |
| `enhancement` | 新功能或功能改善 | 開卡者；工作類型 |
| `documentation` | 文件工作；必要時可與 bug 並用 | 開卡者；工作類型 |
| `repo:<子 repo 名稱>` | 中央卡標示涉及 repo，可複選 | 開卡者；board 篩選與人工判斷責任 repo |
| `scope:XS`／`scope:S`／`scope:M`／`scope:L` | 選一個規模；程式未指定時預設 M | 開卡者；不是優先順序 |
| `human-driving` | 本機／人工開發 | 執行者（`/develop` start 自動掛）；人工開工標記 |
| `auto`、`auto:plan-only`、`auto:auto-pr` | **不再使用**（Routine A／B 已退役） | label 保留不刪；不要再加到新卡 |
| `needs-spec`、`dispatched` | **不再使用**（原 Routine A 產出） | label 保留不刪；舊卡片仍可能帶有，清理與否不影響流程 |
| `duplicate`／`invalid`／`wontfix` | 重複、無效或決定不處理 | maintainer；附原因與相關 Issue |

`repo:*` 目前包含 server、f2e、ai-backend、storage、admin-ui、infra、mcp、worker 八個 `daodao-` 子 repo，供 board 篩選與人工判斷責任 repo。

中央另有 `manual`、`human-coding` 等 Routine B 時代 labels，同樣不再使用；不要拿它們替代 `human-driving`；本規範不刪除既有 labels。

沒有自動派工後，未準備好的卡保持 Todo 即可；人工任務加 `human-driving` 以便在 board 上辨識。

Board 另有「類別」欄位（2026-11-01，#453），每張卡選一個，「產品」「工程」看板依它篩選：

| 類別 | 放什麼 | `board.ts` 別名 |
|---|---|---|
| 產品功能 | 使用者看得到的新功能或改版 | `功能`、`feature` |
| 產品 Bug | 使用者看得到的錯誤 | `bug` |
| 工程流程 | CI、驗收流程、開發工具 | `工程`、`eng` |
| 技術債／維運 | 重構、清理、基礎建設、資料維護 | `技術債`、`維運`、`debt` |
| 清單／報告 | 彙整清單、待決問題，不是可交付任務 | `清單`、`報告`、`list` |

開卡時用 `board.ts set <n> todo --category <類別>` 一起設；事後補或改用 `board.ts category <n> <類別>`。`bug`／`enhancement` label 記工作類型，類別記這張卡給誰看，兩者不互相推導（例如 CI 壞掉是 `bug` label＋工程流程）。

新增或移動尚未分類的卡時必須帶 `--category`，否則 CLI 在寫入前停止。已分類的卡沿用原值，既有卡移至 Done 可略過分類。

GitHub Auto-add 可繞過 CLI。每日稽核用 `board.ts audit --fill-recurring`，只補中央 repo 仍開啟、狀態為 Todo 且未分類的兩種固定格式：有 `code-review` 標籤的「[Review 彙整] YYYY-MM-DD Code Review 報告」歸清單／報告，有 `bug` 標籤的「[驗收 fixture] 每日健康檢查失敗」歸工程流程。只寫類別，寫入失敗仍列在報告。其他卡由開卡人查[未分類視圖](https://github.com/orgs/daodaoedu/projects/10/views/7)判斷。單跑 `board.ts audit` 維持唯讀，預覽補值可加 `--fill-recurring --dry-run`。

Priority 是組織層級的 issue 欄位（不是 Board 自訂欄位），選項為 Urgent／High／Medium／Low，與 scope 分開；不新增 priority labels，也不在標題寫 [P1]。

## 3. Issue state 與 Board Status

Issue 的 open／closed 和 Board Status 分別設定。下表 Status 名稱已存在於 Planning；進入條件是共用流程的管理規則，現有程式尚未完全落實。

| Board Status | 進入條件 | Issue state |
|---|---|---|
| `Todo` | 已開卡，尚未開始；可保留需求缺項 | open |
| `Ready for Dev` | 規格、AC、責任 repo 與執行授權齊備；管理狀態，不觸發自動化 | open |
| `In Progress` | 已開始實作（`/develop` start）；`Need Fix` 開修時也移回這裡 | open |
| `Review` | PR 已開（`/develop` finish）；merged 後仍留此欄，直到 verify-deploy 冒煙通過 | open |
| `Acceptance` | 全部必要 repo 合併 + dev 冒煙通過（verify-deploy `set <n> accept`，自動 assign PM＋交接留言），等 PM 對照 AC 驗收 | open |
| `Need Fix` | verify-deploy 的 dev 冒煙任一 ❌ 或未冒煙，或 PM 驗收退回：待修 | open |
| `Done` | PM 驗收通過並關 issue（內建 `Item closed → Done`）；掛 `acceptance:engineering` 的工程驗收卡冒煙通過後由 verify-deploy 關；無部署需求依事先定義的替代條件 | closed（PM 關；工程驗收卡由 verify-deploy 關） |

移卡一律用 `pnpm -s tsx bin/pipeline/board.ts set <n> <status>`（七欄 option id、別名與 `PM_LOGIN` 在 `bin/pipeline/types.ts`），`board.ts audit` 定期列出 Status 與 issue／PR／labels 的落差；操作手冊見 [move-board-card](../../plugin/skills/move-board-card/SKILL.md)。Board 另開著七個 GitHub 內建 workflow（Item added → Todo、Item closed → Done、Auto-close issue、PR linked／merged、Auto-add），但只對**同 repo** closing-keyword 連結的 PR 生效，sub-repo `Refs` 不會觸發，不能依賴它們移卡。

目前沒有獨立的 Blocked、待部署或 Cancelled Status。處理方式如下：

- Todo 的需求缺項留 Todo；已開工後阻塞保留原階段，摘要填 `blocked`、原因、責任人、成果與下一步。禁止受阻任務繼續派工時另依實際 gate／執行控制處理，文字 blocked 本身不會停止 runner。
- Review 階段用摘要區分「待 code review／待人工驗收／待合併／待部署確認」，不要提早 Done。
- 取消、重複或不處理要寫明結案原因，必要時使用對應 label，close 後將卡片從活躍 Board 封存，避免把未交付任務標成 Done；中央相依範圍由驗收者重新確認。
- 已關閉 bug 若原情境仍失敗，重新開啟並回到 Todo（待調查）或 In Progress（已開始修正）；新問題另開卡並引用原卡。同步校正中央卡，不因其他子卡已完成而掩蓋未解問題。

用[狀態摘要模板](../../plugin/templates/issue-status-comment.md)記錄本次版本、AC 結果、PR、驗收／部署證據、阻塞與下一步；同一摘要持續更新。GitHub 更新後回讀確認。未來 manifest／durable event store 才是自動執行權威，目前人工操作不得捏造 run 或 lease。

## 4. 母卡、子卡、PR 與相依關係

2026-10-09 定案（[#290](https://github.com/daodaoedu/daodao/issues/290)）。依據：Atlassian 的 epic／story 分層（[Epics, stories](https://www.atlassian.com/agile/project-management/epics-stories-themes)：story 從使用者角度、一個 sprint 內完成、有 AC 可測；小 bug／小 UI 調整可獨立不掛 epic）、Linear 的 sub-issues（[Parent and sub-issues](https://linear.app/docs/parent-and-sub-issues)：一張卡放不下但還不到專案規模才拆）、GitHub sub-issues（[Adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues)：最多 100 張、8 層，可跨 repo——這是能力上限，不是建議）。

### 4.1 三種卡

| 卡 | 是什麼 | 例子 |
|---|---|---|
| **母卡** | 一個完整功能，對應一份 PRD／FRD；只放目標、AC 總表與子卡清單 | #138 共同挑戰、#151 空間 |
| **子卡** | 母卡底下一塊 PM 可單獨驗收的工作，有自己的 AC（取自母卡 AC），約一週內做完 | #181 卡片調整、#188 建立場次 |
| **獨立卡** | 不屬於任何功能的小 bug、小調整、技術債、後續改進 | daodao-f2e#1032 |

### 4.2 要不要掛成子卡

問一句：**「這張不做完，母卡的 AC 會不會過？」**

- 會被擋 → 子卡：拆出來的開發工作、驗收發現違反母卡 AC 的問題。
- 不會被擋 → 獨立卡，body 寫「相關：#n」或「#n 的後續改進」：技術債、新想法、其他功能的 bug。
- 子卡 body 寫明對應母卡哪一條 AC；對應不到就不是子卡。

### 4.3 結構

- **只有兩層**：母卡 → 子卡，子卡底下不再掛子卡。
- **子卡一律開在中央 repo**，才會上 board 給 PM 驗收；同一張子卡要動多個 repo 就開多個 PR，不另開 sub-repo 子卡。
- **母卡不直接掛 PR**：實作都在子卡或獨立卡上。
- 開新功能時 request-feature 依 AC 一次拆好子卡；develop 只在子卡或獨立卡上開工。

### 4.4 狀態與驗收

- 子卡／獨立卡各自走 Review → Acceptance → Done，PM 只驗本卡範圍。
- 母卡等子卡全部關閉才進 Acceptance，PM 在 dev 把整個功能走一遍；不可先關母卡。
- 驗子卡／獨立卡沒過 → 移 Need Fix、留言哪裡不對，不另開卡。
- 驗母卡整體沒過 → 母卡底下開新子卡記錄問題，母卡移回 Review。

### 4.5 既有卡片

- #138、#151 這類已直接掛 PR 的母卡維持現狀，新工作照本規則開子卡。
- 掛錯的子卡（後續改進、第三層、開在 sub-repo）逐張確認後移出（`gh issue edit <母卡> --remove-sub-issue <n>`），並在該卡留言說明；`Parent:` 文字行可保留當來源。

`board.ts audit` 檢查：母卡已 close 仍有子卡未關、母卡在 Acceptance 但子卡未全關、出現第三層、子卡不在中央 repo。

### 4.6 其他關聯

| 關係 | 必須記錄 | GitHub 操作與限制 |
|---|---|---|
| 母卡 → 子卡 | 母卡 body 列子卡清單與對應 AC | `gh issue create --parent <母卡>` 或 `gh issue edit <母卡> --add-sub-issue <n>`；回讀 board 的 Parent issue／Sub-issues progress |
| 子卡 → 母卡 | 獨立一行 `Parent: daodaoedu/daodao#123`，並引用母卡 AC IDs | 文字行供人與 AI 反查；原生 sub-issue 關係另外建立 |
| Issue → PR | Issue 交付表與 PR body 雙向記錄 URL、負責 AC、受驗 SHA | 一般參照可供追蹤；不保證自動填入 Linked pull requests 欄位 |
| 子卡 → 相依子卡 | 完整 `owner/repo#N`／URL、阻塞原因、API／schema 前提及部署順序 | 可加原生相依關係輔助，但現有 pipeline 不據此自動排程 |
| Bug → 原功能 | 原需求 Issue、相關 PR 與發生版本 | 只有屬於同一中央交付目標才設 Parent；一般關聯寫參照即可 |

`Parent:` 文字不會自行建立 GitHub 原生 sub-issue 關係。建立後應分別回讀 body 與原生父子關係；本次僅確認 Board 有相關欄位，未證明既有卡片已設定。

子卡相依仍由人確認順序，所有必要 repo 使用同組受驗版本。子卡完成不代表中央完成，中央交付表不能只用第一個 PR 的結果覆蓋整體狀態。

### PR 關聯與關閉時機

使用[PR 模板](../../plugin/templates/pull-request.md)列中央與子 Issue。需部署後驗證的卡片，預設以一般參照記錄，並在完成驗收後人工 close；避免以 closing keyword 在 merge 時提前結案。若任務契約明定 merge 即滿足全部 Done 條件，才使用自動關閉關聯。中央跨 repo 卡不由單一子 PR 自動關閉。

GitHub 內建 board workflow 只認同 repo closing keyword；跨 repo `Refs` 不會觸發任何自動移卡，所以 board 回寫由 `/develop` finish（Review）與 `/verify-deploy`（Acceptance／Need Fix）執行，Done 由 PM 關 issue 產生；不要為了觸發內建 workflow 而提前用 `Closes` 關卡。

## 5. 設定範例

以下號碼皆為示例，不是已建立的 Issue。

| 欄位 | 單一前端 bug，本機修復 | 跨 repo 功能中央卡，先開卡 |
|---|---|---|
| Repo | `daodaoedu/daodao-f2e` | `daodaoedu/daodao` |
| Labels | `bug`、`scope:S`、`human-driving`（先確認子 repo 存在） | `enhancement`、`scope:M`、`repo:daodao-f2e`、`repo:daodao-server` |
| Status | 納入 Planning 時先 Todo，開始修復後 In Progress | Todo |
| 類別 | 產品 Bug | 產品功能 |
| 責任 | 指定修復者與驗收者 | 指定目標負責人與各 repo 責任人 |
| 關聯 | Body 引用原功能；屬於某功能驗收範圍才掛該母卡（§4.2），否則寫「相關：#n」 | 依 AC 在中央 repo 拆子卡並設定原生父子關係（§4.3） |
| 完成 | 回歸驗證、review、適用部署確認後 close | 所有必要子交付符合中央 AC 才 Done／close |

子卡 body 的反查行示例（人與 AI 反查中央卡用）：

```text
Parent: daodaoedu/daodao#123
```

## 6. 已知自動化落差與落地檢查

| 現況 | 管理方式／待實作 |
|---|---|
| 自動派工（Routine A／B）已退役 | 開卡與拆卡全由人工／`/break-down-plan`；要恢復自動派工需另開卡重新設計 |
| `types.ts` 已含七欄（含 Review／Acceptance／Need Fix）；`board.ts set／audit` 為人工移卡與稽核入口 | develop start／finish、verify-deploy、request-feature 各自負責一步（2026-09-20 起）；未跑 skill 就沒人移卡 |
| Routine C 已退役 | merged 後卡留 Review，`/verify-deploy` 依 dev 冒煙結果移 Acceptance（交 PM）／Need Fix，PM 關 issue 才 Done；沒有 cron |
| 內建 workflow 目標欄位 API 讀不到 | 2026-09-20 於設定頁確認並把「Pull request merged」由 Done 改為 Review；之後若再改只能在設定頁看 |
| `Parent:` 與原生父子關係分開 | 人工建立並回讀兩者；`board.ts audit` 檢查第三層與子卡不在中央 repo，`Parent:` 文字一致性尚未檢查 |
| PR parser 只認同 repo closing refs | 部署後關卡流程先人工回寫；待支援一般關聯與延後完成 |
| 可靠回寫、共用任務鎖與完整驗收 gates 仍為目標設計 | 依共用流程分階段落地與演練，文件存在不等於自動化已完成 |

操作前可用下列唯讀命令刷新 labels 與欄位，子 repo 替換實際名稱。寫入時取 live IDs，不從本文複製舊 ID；操作後回讀。

```bash
gh label list --repo daodaoedu/daodao --limit 100 --json name,description
gh project field-list 10 --owner daodaoedu --format json
```
