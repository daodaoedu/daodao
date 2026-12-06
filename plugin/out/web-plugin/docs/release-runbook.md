# 正式站發版手冊

把五個 repo 的 `dev` 發到正式站（`main`）的標準做法。第一次依此執行的是 2026-12-06 的 `v2026.12.06`。AI 執行時用 `release-prod` skill（`plugin/skills/release-prod/SKILL.md`），本檔是步驟正本。

## 分支與版本

| 項目 | 規則 |
|---|---|
| 整合分支 | `dev`，合併後自動部署 dev 環境 |
| 正式分支 | 五個 repo 都是 `main`，合併後自動部署正式站 |
| 發版分支 | `release/YYYY-MM-DD`，從 `origin/dev` 切出，開 PR 到 `main` |
| 版本 tag | `vYYYY.MM.DD`；同日第二次 `vYYYY.MM.DD.1`。打在 `main` 上實際部署的 commit，並建 GitHub Release |
| 單項上線（hotfix） | `hotfix/<slug>` 從 `main` 切出，只挑選要上線的變更，PR 到 `main`。見「三、hotfix」 |

不能直接用 `dev` 當 PR 來源：共用的 branch-base-check 只允許 `release/*`、`hotfix/*` 進 `main`。f2e 舊的 `prod`、server 舊的 `production` 已凍結，只留作追查，不再部署。

## 發布順序（硬性）

```
storage → ai-backend → server → admin-ui → f2e
```

- 每一步部署成功、冒煙通過、負責人點頭後才進下一步。
- 理由：storage 的 migration 只新增、舊程式相容，要最先上；server 依賴 ai-backend 的新端點；前端依賴 server 的新 API。server 上線到前端上線之間舊前端可能有少量 404，所以後三步間隔要短。
- 某個 repo 這次沒有變更就跳過，順序不變。

## 一、發版前（可提早一天做）

1. **盤點差異**：每個 repo 看 `origin/main..origin/dev` 的 commit 數與內容，列出新功能、migration、需要的新環境變數或 secret。
2. **決定上線範圍**：新功能是否全開，還是由功能開關（admin「功能管理」）控制。開關的建議路徑：上線時 `off` → `alpha`（島島組織先用）→ 正式站確認後 `ga`。
3. **環境變數與 secret**：對照 dev 與正式站的 `.env`／GitHub environment，補齊缺的鍵。只比對鍵名與 hash，不在對話、PR 或 issue 貼值。改 VPS 上的 `.env.prod` 前先備份成 `.env.prod.bak-YYYYMMDD-prerelease`。
4. **migration 演練**：把正式資料庫 dump 還原到本機，跑一次這次要上的 migration，確認 0 失敗、重跑時 0 執行（冪等）。還原前要先建 `daodao_readonly` role。
5. **開發版 PR**：五個 repo 各從 `origin/dev` 推 `release/YYYY-MM-DD`，開 PR 到 `main`，標題 `release: vYYYY.MM.DD`。等 CI 全綠，先不合併。
   - f2e 的發版 PR 一定會含 UI 檔，證據閘門要加 `evidence-exempt` label 並在說明寫理由（UI 已在 dev 各自驗過）。
   - PR 說明要有 `## 驗證證據`、`核心旅程不適用：<理由>`、`讀取權限驗證：不適用：<理由>`。
6. **確認排程與對外寄信**：新上線的排程信件會不會一上線就寄。只寄給本人且正式站沒有資料時可以不關；不要用 `DISABLE_SCHEDULED_JOBS`，它會停掉全部既有排程。

## 二、發版當天

### 0. 開始前

- 公告維護時段，請大家暫停往各 repo 的 `dev` push：storage 的 dev 部署會切換 VPS 上與正式站共用的 `/root/daodao-storage` checkout，發版期間不能被觸發。
- **備份正式資料庫**（在 VPS 上，用完整備份，不要加 `-t`）：

  ```bash
  docker exec pg-prod pg_dump -U <user> -Fc <db> > /root/backups/prod-pre-release-YYYYMMDD.dump
  pg_restore --list /root/backups/prod-pre-release-YYYYMMDD.dump | wc -l   # 能列出才算備份成功
  ```

  再複製一份到 VPS 以外。

- **記下回滾點**：每個服務目前跑的 image（`docker ps --format '{{.Names}}\t{{.Image}}'`）；ai-backend 另外 `docker tag` 一份 `prod-rollback-YYYYMMDD`。寫進發版紀錄。

### 1–5. 逐個 repo 合併、確認部署、冒煙

每一步都是：合併發版 PR → 盯 CD 成功 → 確認正式站跑的是新 commit → 冒煙 → 記錄 → 等點頭。

| 步驟 | repo | 合併後的部署 | 冒煙重點 |
|---|---|---|---|
| 1 | storage | `cd-postgres.yml`（push main）跑 `make migrate-sql-prod` | `migration_history` 有本次全部編號且無失敗；舊版 app 登入、看實踐、打卡照常 |
| 2 | ai-backend | `cd.yml`（push main），image `daodao-ai-backend:prod-<sha>` | `/api/v1/health` 200；`/api/v1/feed?limit=1` 匿名與登入都 200；`/metrics` 沒帶 token 回 403；log 沒有 NOAUTH／UndefinedTable |
| 3 | server | `continuous-delivery.yml`（push main）→ `production_app`，image `app:production-<sha>` | `/api/v1/health/ready` 200 且 database、redis 都 ok；server 呼叫 ai-backend 服務端點：沒帶 token 403、帶 token 不是 401/403 |
| 4 | admin-ui | `cd.yml`（push main），image `prod-<sha>` | 瀏覽器：登入、功能管理、組織設定、挑戰、靈感卡頁面都能開，API 全 200 |
| 5 | f2e | `linode-ci.yml` 跑完 → `linode-cd.yml`（workflow_run）→ `prod_product`，image `daodao-product:prod-<sha>` | 瀏覽器：首頁、空間、訊息、挑戰、燈塔（非組織成員應導到 access-required）；API 除權限預期外全 200 |

**確認正式站跑的是新版**：看容器 image tag 帶的 sha 是否等於 `main` HEAD，而不是只看 CD 綠燈。

```bash
ssh daodao 'docker ps --format "{{.Names}}\t{{.Image}}\t{{.Status}}"' | grep -E 'prod|production'
```

**冒煙一律自己用瀏覽器做**（Claude in Chrome，使用者已登入），不要列給人做。只有輸入帳密、付款、CAPTCHA、會對外寄信的動作才交給人或先問。

### 6. 打 tag、建 Release

五個 repo 都完成後，在各自 `main` 上實際部署的 commit 打 tag 並建 Release：

```bash
gh release create vYYYY.MM.DD -R daodaoedu/daodao-<repo> --target <main-sha> \
  --title vYYYY.MM.DD --notes-file <notes.md> --latest
```

說明寫發版日期、發版 PR 連結、部署的 commit。打之前先確認同名 tag 不存在。

### 7. 收尾

- 通知大家可以恢復往 `dev` push。
- 寫發版紀錄（每步的 commit、CD run、冒煙結果、回滾點、發現的問題），貼進對應 issue 或 Release。
- 隔天確認排程：每日洞察等排程在台北 09:00 後有跑、每筆只跑一次。
- 功能開關依計畫從 `off` 推到 `alpha`、再到 `ga`。

## 三、hotfix（只上線一部分變更）

整批發版以外，要把某個已在 dev 驗收過的修正或功能單獨送上正式站時用 hotfix。例：#598 在 dev 驗收通過後，不等下次整批發版就先上線。

### 什麼時候用

| 情況 | 做法 |
|---|---|
| 變更已合進 `dev` 且驗收通過，想先上線 | hotfix：從 `main` 切分支，cherry-pick dev 上的那幾個 commit（本節） |
| 正式站壞了、dev 還沒有修正 | 照一般開發流程先修進 `dev`、在 dev 冒煙，再走本節；真的等不及才直接在 `hotfix/` 修，合併後立刻用 PR 把同一修正帶回 `dev` |
| `dev` 和 `main` 差很多、要上的變更依賴其他未上線的 commit | 改走整批發版，不要硬挑 |

所有變更仍然先進 `dev`、先在 dev 驗收，`main` 只接已驗過的東西。這樣 hotfix 合併後不需要把 `main` 合回 `dev`。

### 步驟

1. **列出要上線的 commit**：每個涉及的 repo，找出該 issue 在 `dev` 上已合併的 PR 與 merge／squash commit（`gh pr list --search "<issue#>" --state merged --base dev`）。
2. **檢查依賴**：看這些 commit 的 diff 有沒有用到 `main` 還沒有的東西：
   - storage migration（要一起上，且 storage 最先上）
   - server 的新 API、OpenAPI 產生的型別（f2e 依賴時 server 要先上）
   - 新的環境變數或 secret（先補到正式站）
   - 功能開關（新功能可用開關先藏起來再上）

   `git log origin/main..origin/dev --oneline` 看 `dev` 比 `main` 多了什麼；有依賴就一起挑，挑太多就改走整批發版。
3. **建分支並 cherry-pick**（每個 repo 各自做，分支同名）：

   ```bash
   git fetch origin
   git switch -c hotfix/<issue#>-<slug> origin/main
   git cherry-pick -x <commit>...        # squash merge 直接挑；merge commit 加 -m 1
   ```

   有衝突就停下來看，不要硬解；衝突通常代表缺了依賴的 commit。
4. **開 PR 到 `main`**：標題 `hotfix: <issue 標題> (#<issue#>)`，說明列出挑了哪些 commit、來源 PR、dev 驗收證據連結、依賴檢查結果。UI 變更沿用 dev 的驗收報告當證據（或加 `evidence-exempt` 並寫理由）。等 CI 全綠。
5. **依發布順序合併、確認部署、冒煙**：同整批發版的步驟 1–5，只做涉及的 repo；順序不變（storage → ai-backend → server → admin-ui → f2e）。冒煙以這次上線的功能為主，再加一輪首頁／登入的基本檢查。hotfix 只動少數 repo，一般不需要暫停 dev push；但涉及 storage 時仍要暫停。
6. **打 tag**：只在涉及的 repo 打。當天沒有其他版本用 `vYYYY.MM.DD`，同日已有就 `vYYYY.MM.DD.1`、`.2`。Release 說明寫明這是 hotfix 和對應 issue。
7. **確認 `dev` 不會少東西**：從 `dev` 來的 commit 本來就在 `dev`。若有直接在 `hotfix/` 改的內容，合併後立刻開 PR 帶回 `dev`。
8. **回報**：在 issue 留言附 hotfix PR、tag、正式站冒煙證據，再依 board 規則移卡。

### 回滾

同整批發版：開 PR revert hotfix 的合併；緊急時先把服務改回記下的舊 image。

## 回滾

| 對象 | 做法 |
|---|---|
| 資料庫 | 不回滾。migration 只新增、舊程式相容；還原 dump 是最後手段，會丟失發版後的寫入 |
| 程式（建議） | 對 `main` 開 PR revert 這次的發版合併（`git revert -m 1 <merge>`），合併後由 CD 重新部署 |
| 程式（緊急） | 在 VPS 把服務改回記下的舊 image tag 重新啟動；之後仍要補 revert PR，否則下次部署又會上新版 |
| 連動 | server 退回時 admin-ui、f2e 要一起退；f2e 單獨退不用動 server；ai-backend 退回要連 compose 一起退 |

## 常見陷阱

- **f2e 的 CD 列表看起來沒部署 `main`**：`workflow_run` 觸發的 run 一律記在預設分支 `dev` 底下，`gh run list --branch main` 篩不到。要看 run log 裡的 `BRANCH_NAME`／`COMMIT_SHA`，或直接看容器 image tag。2026-12-06 曾因此多手動部署一次（無害，但不必要）。
- **f2e 的 `daodao.so` 不跟這次部署換版**：website 由 blog 發布流程管理，`website-managed-sync` 只有在內容 pin 與線上一致時才換。sync 回報 `wait` 時先查有沒有卡住的 blog 排程，不是發版失敗。
- **UptimeRobot 報 401**：`/api/v1/monitor`、`/api/v1/db-info` 已改成只有管理員可讀（#653）。外部監控用 `/api/v1/health/ready`。
- **storage 的 dev 部署會動到正式站的 checkout**：發版期間合併任何 storage PR 到 `dev` 都會觸發，要等發版結束。
- **開 PR 時的 hook**：`gh pr create --body-file` 要求檔案先存在，寫檔和開 PR 分兩個指令。
- **test-integrity 回條**：發版 PR 若需要 `.test-integrity-review.json`，合併後立刻刪掉，否則擋下之後每個 PR。
