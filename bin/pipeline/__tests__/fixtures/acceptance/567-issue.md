> 工程交接模板，由 skill／開發補充；提出者只需確認 PRD 中的需求與驗收。下文 AC 包含既有 FR／TP／AC ID，沿用來源編號，多文件同 ID 加文件 ID，不另訂條件。尚未開始的執行欄位依 README 標記。


schemaVersion: 1
templateVersion: 4

## 目標與範圍

- 使用者問題與完成後可觀察結果：首頁「探索共同挑戰」「探索活動課程」兩個入口點進去，兩頁背景、頁首、搜尋篩選列和卡片外框都不一樣，看起來像兩個產品。完成後兩頁背景與首頁同色、頁首同一種寫法、搜尋與篩選用首頁那一套，卡片外框一致。
- 本次包含／不包含：包含 `/challenges`、`/activities` 兩頁的背景、頁首、搜尋與篩選列、分區標題、空狀態、卡片外框與狀態標籤；挑戰頁新增搜尋與狀態篩選；首頁搜尋列與下拉篩選抽到 `@daodao/ui` 共用。不包含卡片內容欄位（挑戰卡的加入／打卡／進度條、活動卡的主辦人／費用／地點保留）、活動詳情頁、API 變更。
- 風險：UI／i18n（挑戰頁新增篩選字串）；首頁搜尋列抽到共用元件，首頁行為不可改變。活動頁背景原依已封存的 openspec `explore-activities-page` FR-EX-16 設為 very-light-blue，本卡改為 very-light-gray。
- 涉及 repo、相依與部署順序：daodao-f2e（依據：`apps/product/src/app/[locale]/(with-layout)/challenges/page.tsx`、`apps/product/src/app/[locale]/activities/page.tsx`、`apps/product/src/components/showcase/ShowcaseSearchBar.tsx`、`apps/product/src/components/activity/explore-filters.tsx`、`packages/ui/src/components/`）；無相依，單 repo 部署。

## 子卡

none

## 驗收契約

| AC ID | Required | Given／When／Then | Repo | 測試資料／角色 | 必須證據 |
|---|---|---|---|---|---|
| AC-01 | yes | 已登入使用者從首頁點「探索共同挑戰」與「探索活動課程」／看兩頁背景／兩頁背景都和首頁一樣是淺灰色 | daodao-f2e | dev 一般帳號 | 兩頁與首頁並排截圖＋computed background-color |
| AC-02 | yes | 進入兩頁／看頁首／兩頁都是靠左標題＋副標，活動頁不再有「返回」與 X | daodao-f2e | dev 一般帳號、未登入訪客 | 兩頁截圖（登入與未登入） |
| AC-03 | yes | 在兩頁使用搜尋與篩選／點放大鏡、選下拉／外觀與操作和首頁的搜尋、「全部」下拉一樣；挑戰頁可依名稱搜尋、依狀態（即將開始／進行中／已結束）篩選；活動頁可依狀態與費用篩選 | daodao-f2e | dev 有多筆挑戰與活動的資料 | 操作截圖＋篩選邏輯單元測試 |
| AC-04 | yes | 篩選為「全部」／看清單／兩頁都依狀態分區，區標題寫法一致（圖示＋標題＋數量）；選某個狀態時只顯示該區 | daodao-f2e | 同上 | 截圖 |
| AC-05 | yes | 看卡片／兩頁卡片的圓角、邊框、滑過效果、狀態標籤位置與樣式一致；挑戰卡仍可加入／打卡，活動卡仍顯示主辦人與費用 | daodao-f2e | 已加入與未加入的挑戰、免費與付費活動 | 截圖＋加入挑戰冒煙 |
| AC-06 | yes | 篩選結果為空／看清單區／兩頁都顯示同樣的虛線框空狀態 | daodao-f2e | 搜尋不存在的字 | 截圖 |
| AC-07 | yes | 首頁使用搜尋與「全部」下拉／操作／行為與改版前相同（工程驗收項） | daodao-f2e | dev 一般帳號 | 首頁改前改後截圖＋既有測試通過 |
| AC-08 | yes | 手機寬度（375）開兩頁／看版面／沒有橫向捲動，搜尋列與篩選不破版 | daodao-f2e | — | 375／768／1280 三寬度 scrollWidth 探針 |

- 「必須證據」欄的 API 回讀、測試、log 由工程在冒煙與 PR 提供，PM 依畫面判定；只能用 API 或測試驗的 AC 在 Given／When／Then 後標「（工程驗收項）」，交 PM 驗收時不列入 PM 步驟。
- 每條 AC 的「必須證據」存在才能標 pass；只有測試通過不算驗證完成。
- 驗收方式：PM（預設）——兩頁外觀變化 PM 在 dev 看得出來。
- Done 條件：daodao-f2e PR merge 到 dev、部署 app-dev、冒煙通過、PM 驗收通過。

## 狀態

- Merge：人工；人工驗收：pending
- Ready 缺項：none
- 阻塞與下一步：none；下一步 develop 開工

## 附錄 A：需求來源

- 中央 Issue：daodaoedu/daodao#567（https://github.com/daodaoedu/daodao/issues/567）
- 任務指派：沿用 GitHub Assignees
- Google 需求文件：不適用：需求來自 2026-11-25 對話與規劃文件
- 核准需求快照：`docs/plans/2026-11-25-explore-pages-ui-unify.md`（daodao root，未 commit）；決策者為使用者，2026-11-25 對話確認
- Acceptance snapshot：本卡驗收契約
- POC：不適用：沿用首頁既有元件，無新 POC
- Drive 任務資料夾／驗收群組：尚未開始

## 附錄 B：驗收環境

- 環境／語系／瀏覽器／viewport／DPR：app-dev、zh-TW、Chrome、375／768／1280、DPR 2
- POC 容差與差異決策：不適用：以首頁現有搜尋列與下拉篩選為基準
- 真實後端驗證：server-dev；加入挑戰後 reload 確認卡片狀態

## 附錄 C：交付紀錄

| Repo | 子 Issue | Base SHA | Head SHA | PR | 受驗後端 image／schema version | 狀態 |
|---|---|---|---|---|---|---|
| daodao-f2e | 尚未開始 | 尚未開始 | 尚未開始 | 尚未開始 | N/A：無後端變更 | 尚未開始 |

- 驗收報告／manifest／acceptance key：尚未開始
- AC 結果：尚未開始
- 回報同步狀態：尚未開始

