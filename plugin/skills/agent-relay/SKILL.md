---
name: agent-relay
description: 派多個 agent CLI（codex、omp、opencode、claude）分工做調研或名單蒐集，含冒煙、背景派工、交叉查核、雙評分分級與整合；指揮者不限 Claude。使用於「多 agent 協作」「派給 codex／omp」「分工調研」「名單要交叉查核」。
---

# agent-relay — 多 agent 調研派工

指揮者（conductor）＝讀這份 skill 的 agent，可以是 Claude Code、Codex、omp 或 opencode。
工人（worker）＝透過 `scripts/dispatch.sh` 叫起來的其他 CLI。指揮者自己也可以接工作包。

所有狀態都寫在一個工作目錄（下稱 `$W`，預設 repo 根目錄的 `.research/<topic>/`，已在 .gitignore，不進版控；要留存的結論另寫到 `docs/`），換指揮者時新的指揮者讀 `$W/progress.md` 就能接手。

下文的 `scripts/`、`references/` 都相對於本 skill 目錄（安裝版在 plugin cache；repo 內是 `plugin/skills/agent-relay/`）。

## 流程

### 1. 規劃（交給使用者確認後才派工）

寫 `$W/plan.md`（範本 `references/templates/plan.md`）：
- 要回答的問題 → 每題一份產出 → 「夠了」的標準
- 工作包表：負責 agent、查核 agent、產出檔名
- 名單類工作包要寫篩選門檻與評分表（`references/templates/scoring.md`）
- 決策區：已定案（附日期）／待決定

分工原則：
- 事實錯一個就出事（法規、補助、價格）→ 最強的模型，查官方原文
- 結構化、要寫腳本、清洗去重 → Codex
- 廣度蒐集、起草 → 免費模型；**一律要另一個 agent 交叉查核**
- 查核者不可是產出者本人

使用者說「不要限縮」「數量是下限」這類話時照字面寫進決策區。

### 2. 冒煙（每個 session 第一次派工前）

```bash
bash scripts/smoke.sh "$W" codex omp opencode
```
三個都回對答案（含來源 URL）才派正式工作。失敗看 `references/gotchas.md`。

### 3. 派工

1. 寫 `$W/common-rules.md`（範本 `references/templates/common-rules.md`：背景、來源規則、隱私、不對外動作）
2. 每個工作包寫 `$W/brief-<wp>.md`（範本 `references/templates/brief.md`），開頭要求先讀 common-rules，寫死輸出絕對路徑
3. 背景派工，可並行：
   ```bash
   bash scripts/dispatch.sh <agent> "$W/brief-<wp>.md" "$W" <wp> &
   ```
   log 落在 `$W/log-<wp>-<agent>.txt`，最後一行是 `exit <code>`。
4. 在 `$W/progress.md` 記一行：時間、工作包、agent、狀態。
5. 查進度：`bash scripts/status.sh "$W"`。不要把 log 全文讀進 context，只看產出檔與 `## 自評`。

有相依的工作包（例：名單資格核對要等法規矩陣）先派能獨立做的部分（長名單），閘門過了再派下一段。

### 4. 交叉查核（閘門）

用 `references/templates/verify-brief.md` 產生查核任務派給另一個 agent。查核者只拿產出檔與來源 URL，不拿原 agent 的推理。每列標 `verified`／`unverified`／`wrong`；`wrong` >20% 整包退回重做。

### 5. 名單評選（名單類工作包）

長名單 → 硬性門檻 → 兩個 agent 依同一評分表各自評分（互不可見）→ 分差 ≥15 或任一項 0 分由指揮者回原始來源裁定 → 分級 A ≥75／B 60–74／C <60 → 指揮者抽查全部 A 級，錯誤率 >10% 整批重評。每個分項要有理由＋證據 URL，沒證據給 0 分。

合併兩份評分：`python3 scripts/merge_scores.py a.csv b.csv out.csv --id <欄位> --gap 15`。

### 6. 整合

指揮者讀各產出的結論段與自評，寫 `$W/../<topic>-research.md` 或使用者指定的位置。數字回指來源；推論明確標「推論」。最後更新 progress.md。

## 換人指揮

- 新指揮者：讀本 skill → `$W/plan.md` → `$W/progress.md` → `scripts/status.sh`。
- 指揮者不要派工給自己用的同一個 CLI 當查核者（避免自己查自己）。
- 模型可用環境變數換：`CODEX_MODEL`、`OMP_MODEL`、`OPENCODE_MODEL`、`CLAUDE_MODEL`（預設見 `scripts/dispatch.sh`）。

## 安全界線

- **worker 有工具權限**：dispatch.sh 讓 worker 能上網、讀寫檔、跑指令（調研要用）。只在 `$W` 裡跑，`$W` 不可放憑證或私密資料。opencode 的免費模型曾在權限全拒的設定下仍讀檔、執行 shell（見 review-change 的 `references/engines.md` 步驟 4），所以 opencode 只派純調研工作，不派要碰 repo 或家目錄的工作；有疑慮就改派 codex（`workspace-write` sandbox）。

- worker 不對外發訊息、不填表、不註冊、不登入。
- **MCP 也算工具**：worker 會沿用使用者裝好的 MCP（可能含寫入文件、寄信、查正式 DB）。claude worker 預設不放行 MCP，要用時以 `CLAUDE_EXTRA_TOOLS` 逐一列出唯讀工具；omp／opencode 無法逐一限制，派工前確認該機器的 MCP 設定沒有寫入型或正式資料的工具，否則改派 codex 或 claude。
- 名單只收公開職業／公司資訊，不收私人電話、私人信箱、身分證號。
- 派工前檔案若含使用者私密資料，不要放進 brief。
