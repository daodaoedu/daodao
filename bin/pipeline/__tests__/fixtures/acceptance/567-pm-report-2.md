<!-- daodao:acceptance-report spec=7348072868 result=BLOCKED -->
# 驗收說明

## AC-04、AC-05 補驗通過，整卡驗收待補齊

@vincentxuu 本次補驗已通過，請補齊完整交接後重新請驗收。

- [Issue #567](https://github.com/daodaoedu/daodao/issues/567) 於 2026-12-02 晚間（台北時間）實測，發布前確認 [Planning](https://github.com/orgs/daodaoedu/projects/10) 的 Status 為 Acceptance。
- 依據 vincentxuu 的[補驗交接 #7348072868](https://github.com/daodaoedu/daodao/issues/567#issuecomment-7348072868)，2026-12-02 22:09 建立及更新（台北時間）。已核對作者在本 repo 的權限為 admin。
- 環境為 [DaoDao Dev](https://app-dev.daodao.so/activities)，中文，指定 Google 一般使用者，桌機 1280×720 CSS px。測試活動為 QA347 專用驗收組織的 201、202，並在挑戰 210 觀察滑過效果。
- 整體結果為 BLOCKED。補驗 3 步通過，原契約仍有 5 項 PM AC 未納入本次交接。報告確認後，卡片留在 Acceptance，會加上 acceptance:blocked。

## 驗收步驟

| 步驟／對照 AC | 操作與預期 | 實際結果／證據 | 結果 |
|---|---|---|---|
| 1／AC-04 | 打開活動探索頁，在「全部」依序顯示即將開始、進行中、已結束 | 顯示即將開始 · 1、進行中 · 4、已結束 · 5。活動 201 在第一區。圖 1 | PASS |
| 2／AC-04、AC-05 | 只選「付費」，確認結果與價格，再清除篩選 | 只顯示活動 202，發起人為 peggytest、費用為 NT$500。「清除篩選」後恢復原本三個分區。圖 1–2 | PASS |
| 3／AC-05 | 滑過活動 202 與共同挑戰卡 | 實際滑過兩張卡，各上移 3 CSS px、邊框變青綠色並出現 0 12px 26px 陰影，圓角維持 20 px。圖 3–6 | PASS |
| 補充對照／AC-04 | 選「開放報名」，核對仍可報名的測試活動 | 只顯示「開放報名」區，活動 201、202 皆在結果內。 | PASS |
| AC-01、AC-02、AC-03、AC-06、AC-08 | 原始契約中的其餘 PM 驗收項 | [上一輪 PM 報告](https://github.com/daodaoedu/daodao/issues/567#issuecomment-7346416927) 有實測紀錄，本次交接未列這些步驟，現行覆蓋檢查仍列待補。 | BLOCKED |
| AC-07 | 原始契約指定由工程驗收 | 已核對[工程冒煙](https://github.com/daodaoedu/daodao/issues/567#issuecomment-7166572835)及契約雜湊，PM 未重跑。 | 工程 PASS |

## 參考稿比對

依交接互相比對活動卡與共同挑戰卡。未指定設計稿。

## 失敗與阻擋

本輪實測未發現與補驗預期不符的情形。以 main 的驗收檢查器（3f021b4）讀原 issue 及實際交接，交接標題「🙋 重新請驗收」未符合檢查器要求的「🙋 請驗收」。以目前交接重跑覆蓋檢查，AC-01、AC-02、AC-03、AC-06、AC-08 仍待補齊。

## 截圖證據

圖 1｜AC-04 清除篩選後恢復三個分區，可見活動 201。

<img width="1264" height="2371" alt="clipboard" src="https://github.com/user-attachments/assets/b909c0c7-5e9d-4e50-9b59-82d1ceb0c612" />

圖 2｜AC-05 選「付費」後只剩活動 202，顯示 NT$500 與發起人。

<img width="765" height="565" alt="clipboard" src="https://github.com/user-attachments/assets/a532c975-d466-4757-9348-6f6113df52ad" />

圖 3｜AC-05 付費活動卡滑過前。

<img width="770" height="490" alt="clipboard" src="https://github.com/user-attachments/assets/e57009f0-1328-4c3c-8f28-69d4e7d5bf55" />

圖 4｜AC-05 付費活動卡滑過後，可見邊框與陰影。

<img width="795" height="525" alt="clipboard" src="https://github.com/user-attachments/assets/babc2c17-03af-44fa-9a13-8343d6ed7922" />

圖 5｜AC-05 共同挑戰卡滑過前。

<img width="390" height="510" alt="clipboard" src="https://github.com/user-attachments/assets/739994e2-928a-4bb7-9353-040d09d26989" />

圖 6｜AC-05 共同挑戰卡滑過後，可見青綠色邊框與陰影。

<img width="395" height="503" alt="clipboard" src="https://github.com/user-attachments/assets/c3745c58-7b42-4800-a9d7-180d9156ce27" />

## 清理狀態

本輪只操作篩選與滑鼠，未建立或修改產品資料。依交接，活動 201、202 與挑戰 210 由工程封存。

## 已知限制／本次未驗收範圍

本輪依交接聚焦 AC-04、AC-05，挑戰 210 的加入與重整回讀由工程冒煙，PM 只觀察卡片滑過效果。

## 後續事項

補齊未開始及付費活動後，上一輪的資料缺口已可重驗。請用「🙋 請驗收」標題重新交接，並列出原契約其餘 PM AC 的驗收步驟與對應證據，以完成整卡驗收。