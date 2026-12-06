<!-- daodao:acceptance-report spec=7166683281 result=BLOCKED -->
# 驗收說明

## 本次驗收未完成，測試受阻

@vincentxuu 本次驗收受阻，請協助排除後重新請驗收。

- [Issue #567](https://github.com/daodaoedu/daodao/issues/567) 在 [Planning 看板](https://github.com/orgs/daodaoedu/projects/10) 的狀態為 Acceptance，發布前已重新確認。
- 採用 2026-11-25 23:20（台北時間）由 vincentxuu 建立的[交接留言 #7166683281](https://github.com/daodaoedu/daodao/issues/567#issuecomment-7166683281)，原留言尚未更新。
- 2026-12-02 晚間於 [DaoDao Dev](https://app-dev.daodao.so/) 使用指定的一般使用者測試帳號及未登入訪客驗收。桌機為 1280×720，手機為 390×844，並補驗原始 AC 指定的 375 px 寬度（375×844），皆為 CSS px。
- 整體結果為 **BLOCKED**。報告確認後，將加上 `acceptance:blocked`，卡片留在 Acceptance。

## 驗收步驟

| 步驟／AC | 操作與預期 | 實際結果與證據 | 結果 |
|---|---|---|---|
| 1、4／AC-01、AC-02 | 從首頁依序開兩個探索頁，比對底色及頁首 | 三頁內容區底色皆為 `oklch(0.972 0.0021 197.1)`。兩個探索頁有靠左的標題及副標，頁首無返回或 X。圖 3–5 | PASS |
| 2、3／AC-03、AC-04 | 核對桌機搜尋與篩選，依名稱和狀態切換共同挑戰 | 搜尋欄直接可見。輸入「驗收共同挑戰」只留下對應卡片。選進行中或即將開始會顯示對應分區，標題有圖示、名稱與數量，已結束當下查無卡片。圖 4、6 | PASS |
| 4、5／AC-03、AC-04 篩選 | 活動頁選「已結束」與「免費」 | 兩顆按鈕為實心，清單只剩 5 筆已結束的免費活動，有「清除篩選」。圖 5 | PASS |
| 4、5／AC-04 預設分區與清除 | 按「清除篩選」，回到交接所列的三個分區 | 重整後重跑兩次，清除後皆只有「進行中 · 3」與「已結束 · 5」。單選「開放報名」仍是同三筆已標示進行中的活動（159、158、105）。當下缺少可核對第三區的未開始活動。圖 1–2 | BLOCKED |
| 6／AC-05 | 比較卡片外觀、狀態標籤、發起人與費用 | 兩頁有 20 px 圓角、細框與左上角白底狀態標籤。看到共同挑戰的「現在加入」及「打卡」入口，活動卡顯示發起人與「免費」。付費篩選查無活動，實際滑過效果及加入／打卡送出未完成驗收。圖 1、4、9 | BLOCKED |
| 3、原始契約／AC-06 | 兩頁分別輸入「不存在的挑戰」 | 兩頁皆顯示白底、20 px 圓角的虛線框，以及各自的無結果提示。圖 6–7 | PASS |
| 7／AC-02 | 登出後開兩個探索頁 | 都有「登入／免費加入」，無登入後導覽預留空間，主內容置中。圖 8–9 | PASS |
| AC-07 | 首頁搜尋與下拉的改版前後比對 | [工程證據留言](https://github.com/daodaoedu/daodao/issues/567#issuecomment-7166572835) 有 AC-07 PASS 記錄，依原契約的工程驗收方式，PM 本輪未重跑。 | 工程已記錄 |
| 8、9／AC-08 | 在 390×844 及 375×844 檢查兩頁 | 活動放大鏡展開後，搜尋框獨占一列，狀態與費用移到下一列。共同挑戰下拉完整可見。兩頁的內容寬度均未超出可視寬度。圖 10–11 為 390×844。 | PASS |

## 參考稿比對

依交接比較 Dev 首頁與兩個探索頁。沒有另指定設計稿。

## 失敗與阻擋

- AC-04 仍需一筆在驗收時段尚未開始的活動，以核對「全部」下的第三區以及清除篩選後的還原結果。
- AC-05 仍需一筆可見的付費活動，並補驗滑過效果。加入及打卡本輪查到入口，交接指定為畫面唯讀，因此未送出。

## 截圖證據

**圖 1｜AC-04 清除篩選後的活動清單**

<img width="745" height="480" alt="活動頁回到全部，第一個分區為進行中" src="https://github.com/user-attachments/assets/1f33cdc1-4af3-47d3-ae46-265ed08da3ff" />

**圖 2｜AC-04 單選開放報名時的清單**

<img width="744" height="385" alt="開放報名三筆結果，前兩張卡片仍標示進行中" src="https://github.com/user-attachments/assets/3ad000c0-fd2a-4543-918b-f89aa165863d" />

**圖 3｜AC-01、AC-03 首頁的底色與搜尋列**

<img width="640" height="155" alt="首頁探索入口和搜尋列" src="https://github.com/user-attachments/assets/86219368-5c15-4a4c-878f-b42d69b28f47" />

**圖 4｜AC-01、AC-02、AC-04、AC-05 共同挑戰桌機頁**

<img width="765" height="630" alt="共同挑戰標題、搜尋、分區和挑戰卡" src="https://github.com/user-attachments/assets/b17ae732-44c1-44a7-8dcd-3a716dbb9644" />

**圖 5｜AC-03、AC-04 已結束與免費合併篩選**

<img width="770" height="253" alt="活動課程篩選按鈕和已結束免費結果" src="https://github.com/user-attachments/assets/bb65a0aa-af8e-4c5f-8cec-a2d673e93c67" />

**圖 6｜AC-06 共同挑戰無結果畫面**

<img width="765" height="390" alt="找不到符合的共同挑戰與白底虛線框" src="https://github.com/user-attachments/assets/f0c4d818-32b7-49ec-814c-787e66a2d139" />

**圖 7｜AC-06 活動課程無結果畫面**

<img width="765" height="380" alt="找不到符合的活動與白底虛線框" src="https://github.com/user-attachments/assets/ed033694-a214-46e8-8741-e4307a05942d" />

**圖 8–9｜AC-02 兩個探索頁的訪客版**

<img width="1265" height="712" alt="訪客版的登入、免費加入及探索頁首" src="https://github.com/user-attachments/assets/8f6e0f41-daf6-40ee-972a-17710021cfd0" />

<img width="1265" height="712" alt="訪客版的登入、免費加入及探索頁首" src="https://github.com/user-attachments/assets/6e5b2165-2bb3-4c8f-9949-63792a0cd2a8" />

**圖 10–11｜AC-08 手機活動搜尋展開與共同挑戰下拉**

<img width="375" height="812" alt="390×844 CSS px 手機版測試畫面" src="https://github.com/user-attachments/assets/7f2f1247-85d3-48e5-a7f0-b862a22c63d7" />

<img width="375" height="812" alt="390×844 CSS px 手機版測試畫面" src="https://github.com/user-attachments/assets/02f65790-72bf-48d0-aef0-aafed33d618b" />

## 清理狀態

未建立或修改測試資料。已恢復預設 viewport。訪客步驟使用 Dev 登出完成。

## 已知限制／本次未驗收範圍

App 暫不驗收。共同挑戰介紹頁依交接排除，見 [#570](https://github.com/daodaoedu/daodao/issues/570)。本輪以原始契約逐項人工核對，未跑機械覆蓋檢查。

## 後續事項

補齊未開始及付費活動的 Dev 測試資料後，重驗 AC-04、AC-05。請在重新交接時附上資料連結或 ID，並註明「開放報名」與「進行中」可重疊時，預設分區的預期結果。