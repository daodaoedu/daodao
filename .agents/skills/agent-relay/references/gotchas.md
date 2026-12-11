# 實跑陷阱（2026-12-11 起累積）

- `codex --search` 是**頂層旗標**，要寫在 `exec` 前：`codex --search exec ...`。寫在後面會報錯。
- codex 輸出混有 hook 訊息（`hook: Stop ...`），用 `-o <file>` 取最後訊息，log 只當除錯用。
- macOS 沒有 `timeout` 指令（GNU coreutils 才有 `gtimeout`）；不要在派工指令裡用 `timeout`。
- 背景執行 CLI 要接 `</dev/null`，否則可能卡在等 stdin。
- opencode 會沿用使用者的 MCP（例：Groundlane），免費模型也能正確呼叫工具；omp `-p` 為非互動模式。
- 免費模型（Muse Ember 等）在冒煙題表現正確，但長任務幻覺風險高：一律交叉查核，價格／人名／法規條件不可只靠單一免費模型。
- 指揮者別讀 worker 的 log 全文進 context；只看產出檔、`## 自評` 和 `scripts/status.sh`。
