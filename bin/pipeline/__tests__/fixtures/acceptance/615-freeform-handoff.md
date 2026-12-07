## ✅ 已合併並部署到 dev，工程冒煙通過，請 PM 驗收

- PR：[daodao-server#773](https://github.com/daodaoedu/daodao-server/pull/773)（merge `cde12cbd`）、[daodao-f2e#1335](https://github.com/daodaoedu/daodao-f2e/pull/1335)（merge `d79b56d2`）
- 驗證報告（Google 文件，含截圖）：[Task 615 驗證報告](https://docs.google.com/document/d/1BUhIK1XvXIzapXPXdGZU6uBFWnX6I6AOZCemGlxEEYk/edit)

| AC | dev 結果 |
|---|---|
| AC-01 | 未登入、已登入未加入：線上與混合場次都顯示「加入後即可查看會議連結」，沒有連結 ✅ |
| AC-02 | 已加入：線上場次顯示「加入線上聚會」，指向設定的網址並開新分頁；混合場次同時顯示實體地點 ✅ |
| AC-03 | 只有實體地點：未加入顯示「加入後即可查看」，已加入顯示地點；兩者皆無顯示 N/A ✅ |
| AC-04 | 匿名、未加入、已退出都拿不到 `meetingUrl`（回應本文也沒有網址），只有已加入者拿得到；`Cache-Control: private, no-store`，Cloudflare 不快取；拿成員的 ETag 重新請求也不會取得成員回應 ✅ |

桌機 1280 與手機 390 寬度都沒有版面溢出。

PM 驗收可用：[活動 150（線上，已結束）](https://app-dev.daodao.so/zh-TW/activities/150)、[活動 158（只有實體）](https://app-dev.daodao.so/zh-TW/activities/158)、[活動 105（兩者皆無）](https://app-dev.daodao.so/zh-TW/activities/105)。混合場次是暫時幫 158 設會議網址驗的，驗完已還原；PM 要看混合情境，可以在燈塔幫 158 填會議連結。

Known incomplete scope：AC-04 的「同一 JWT 從已加入改成退出／移除後重新讀取」沒有在 dev 改成員狀態重驗，沿用 server#773 的本機 PostgreSQL 驗證；dev 已用另一個已退出帳號（活動 76）確認拿不到網址。

