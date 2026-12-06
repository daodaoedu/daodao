# 交接前盲測重播

寫交接稿的 session 知道每一步該看哪裡，自己重播容易把「測不到」記成通過。#567 的交接寫「依即將開始／進行中／已結束分區」，工程重播記為通過，PM 到場只有兩區；#575 要求 PM 斷網重試，PM 的瀏覽器做不到。盲測重播讓一個只拿到交接稿的獨立 session 照字面做一次，在交給 PM 前先撞到這些缺口。

它補的是同帳號重播看不到的盲點，不取代同帳號重播、帳號前置檢查、lint 或覆蓋檢查，也不是 PM 驗收。

## 什麼時候跑

交接稿凍結、lint 通過之後，發布交接留言之前。交接稿之後有任何改動，盲測結果就失效，要重跑。

## 步驟

1. **產生說明**。`<gate_dir>` 是發布鏈使用的最新 `origin/main` checkout：

   ```bash
   pnpm -C "$gate_dir" -s exec tsx "$gate_dir/bin/pipeline/acceptance-blind-replay.ts" brief <留言檔絕對路徑>.md --out "$TASK/blind-replay/brief.md"
   ```

2. **準備瀏覽器**。由協調的 session 開一個獨立的瀏覽器工作階段，用 dev-login 登入交接稿指定的 PM 測試帳號並確認帳號選單顯示的身分。交接稿有多個帳號時，逐一準備，並在交給執行者時只說明「目前登入的是哪個帳號」。不碰 Google 憑證。

3. **開一個新的獨立 session 執行**。只給它 `brief.md` 和已登入的瀏覽器，不給 task.md、issue、PR、冒煙紀錄或口頭補充。它問問題時不回答內容，請它照 brief 記成 `unclear`。Claude Code 用不帶對話脈絡的新 subagent；不要用會繼承目前脈絡的方式。沒有辦法開獨立 session 的客戶端，這一步記「未執行」，不由寫稿的 session 自己代跑後填通過。

4. **檢查結果**。執行者把結果寫到 `$TASK/blind-replay/result.json`：

   ```bash
   pnpm -C "$gate_dir" -s exec tsx "$gate_dir/bin/pipeline/acceptance-blind-replay.ts" check "$TASK/blind-replay/result.json" --draft <留言檔絕對路徑>.md
   ```

   exit 0 才繼續發布鏈。exit 1 時不發交接留言、不移 Acceptance。

5. **還原**。盲測會照步驟建立或消耗資料。跑完依同帳號重播的還原方式把 PM 起點還原並回讀，再進 preflight。會消耗一次性資料的步驟，先用可重建的資料或另一份等價資料跑盲測，不用掉留給 PM 的那一份。

## 結果怎麼處理

| 檢查器回報 | 意思 | 怎麼修 |
|---|---|---|
| `state-missing` | 交接說應該看到的狀態或分區，現場 0 筆 | 補資料後重跑；補不了就把該條 AC 在 coverage 列 pending、交局部驗收 |
| `step-blocked`（缺資料／帳號或角色不符） | 照字面做不到 | 補資料、換成 PM 能用的帳號，或把前提寫進步驟 |
| `step-blocked`（PM 的工具做不到） | 步驟要求斷網、注入錯誤、PM 設不到的尺寸等 | 該分支只能由工程驗時，依原始契約的工程驗收項處理；不能為了過檢查擅改需求分類，原始契約沒標就先回到需求端確認 |
| `step-blocked`（步驟無法照字面執行） | 步驟少了入口、資料名稱或預期 | 改寫步驟 |
| `state-unexpected` | 交接說不該出現的東西（例如「沒有返回」），現場有 | 同 `step-mismatch` |
| `step-mismatch` | 做得到但結果與預期不同 | 先查是產品問題還是交接稿寫錯；產品問題依冒煙未過處理 |
| `draft-drift`、`step-coverage`、`extra-inputs` | 結果不是這份稿的完整盲測 | 重跑 |

修完交接稿就是新的一版：重跑 lint、同帳號重播與盲測。

## 能證明與不能證明的

- 檢查器驗結果結構、與交接稿的綁定、每一步各有一筆，以及沒有任何一步做不到。
- 它無法證明執行者真的沒看過其他資料，也無法證明畫面操作確實發生；這兩件事靠步驟 3 的隔離與保存下來的操作紀錄。
- 執行者用 dev-login 的工作階段，不是 PM 的 Google 登入與 PM 的瀏覽器。Google 登入本身、PM 瀏覽器特有的限制仍可能在 PM 那邊才出現。
- 目前不在收據檢查（`check-post-merge-closeout.py`）的必要欄位內：exit 1 要靠照本文件執行的 session 停下來，沒有 hook 自動攔截。
