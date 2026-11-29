# develop 實跑陷阱

規則說要做、第一次做卻會卡 5–10 分鐘的地方，依階段分組。每條是「症狀 → 做法」，附出處 issue。遇到列在這裡的症狀，先照做法處理，再懷疑程式碼。

POC 比對的陷阱在 [poc-compare.md](poc-compare.md)「`.dc.html` POC 的已知陷阱」段；核心旅程矩陣的分組規則在 [journey-matrix.md](journey-matrix.md)。

## 環境準備（Phase 1.4）

- **daodao-server 起不來，log 出現 `FUTURE_LETTER_ENCRYPTION_KEYS is required`**：`projects/` 的 `.env` 沒有這兩個變數。在 worktree 的 `.env` 補上 `FUTURE_LETTER_ACTIVE_KEY_VERSION=v1` 與 `FUTURE_LETTER_ENCRYPTION_KEYS={"v1":"<openssl rand -base64 32 的輸出>"}`，dev 用隨機 key 即可。（#167）
- **server 的 `openapi.json`／`openapi.yaml` 冒出十幾萬行 diff**：`pnpm dev` 啟動時會重寫這兩個檔，而 origin/dev 的檔案排序早已和產生器輸出不同。commit 前先 `git diff --stat`，只 commit `generated/openapi-types.ts`；兩個檔用 `git checkout origin/dev -- openapi.json openapi.yaml` 還原，重生留給獨立 chore PR。已經進 commit 的，`git reset --soft HEAD~1` 後還原再重做。（#167、#236）
- **本機連不到 `*.orb.local`（OrbStack DNS 解不到）**：指令列覆寫連線。server 用 `DATABASE_URL=…@127.0.0.1:5423`；ai-backend 用 `POSTGRES_DB_HOST=127.0.0.1 POSTGRES_DB_PORT=5423 REDIS_URL=redis://<docker inspect 出的 IP>:6379`，平台 AI 加 `INSIGHT__LLM_BACKEND=cloudflare`。（#189）

## 開發與瀏覽器驗證（Phase 2–3）

### f2e

- **跑完 `pnpm lint`／`pnpm typecheck` 後瀏覽器掉登入**：turbo 會觸發 `packages/config` 的 `generate:env`，把 `generated/env.ts` 的 `NEXT_PUBLIC_API_URL` 蓋回 `http://localhost:4000`，middleware 連不到 worktree 的 server，導去 `/auth/login` 並清掉 cookie。瀏覽器驗證期間先別跑 turbo；跑了就立刻 `cd packages/config && NEXT_PUBLIC_API_URL=http://localhost:<server port> pnpm generate:env`。掉登入時先開公開頁（`/zh-TW/challenges`）重設 cookie，再進目標頁。（#189）先跑 `check-api-url.mjs`（見 browser-verify.md 開跑前檢查第 3 項）確認；根本解法是把 worktree 自己那份 `.env.local` 的 `NEXT_PUBLIC_API_URL` 改成任務的 server port，之後 turbo 重新產生也不會再蓋錯。
  - **`.env.local` 設對了還是被蓋（#577）**：turbo `build` 的 outputs 含 `generated/**`，`.env*` 不在快取鍵裡，命中快取時會直接還原舊的 `env.ts`（看檔頭「生成時間」是否早於今天）。還原到 `env = {}` 時前端退回 prod 的 `api.daodao.so`，本機解析不到，頁面沒資料但不一定掉登入，量測會在空資料上「全過」。每次跑完 turbo（含 commit 前的 lint／typecheck）都先 `grep -c '<server port>' packages/config/generated/env.ts`，不對就重產生並重啟 `next dev`（turbopack 不會重讀）。
- **畫面顯示 `namespace.key_name` 這種 raw key**：locale 佔位符寫成 i18next 風格 `{{count}}`。next-intl 用 ICU 格式 `{count}`，寫錯不會被 typecheck／lint 抓到，執行時 `INVALID_MESSAGE: MALFORMED_ARGUMENT` 後 fallback 成 key。查法：`grep -n "{{" packages/i18n/src/locales/*.json`。（#273）
- **practices 的 `/summary`、`/edit` 量到的是詳情頁**：非 owner 會被 `isOwner && isExpired` 導回詳情頁。測試資料用**登入者本人擁有、且 `end_date` 已過**的 practice。dev-login JWT 的 `id` 是 `users.id`（內部整數），`_id` 才是 external UUID，判斷 owner 要用 `users.id` 對 `practices.user_id`。（#240）
- **不同 route 需要不同身分**：`/auth/onboarding` 要 dev-login `mode=temp` 的新用戶、`/auth/verify-email/pending` 要未登入、`/practices/copy-success` 要帶 `?practiceId=`。rect-probe 的 `routes.json` 每條可指定 `user`／`temp`／`none`。（#239）

### 同帳號重播與 PM 環境不一致（#473）

- **工程同帳號 PASS，PM 英文畫面卻顯示通用錯誤**：先對照同一部署 revision、身份與 fixture，再沿 PM 實際語系的直接網址重播錯誤分支。記錄 browser locale、頁面 HTML 語系與畫面訊息；API 的409或未新增版本，只證明拒絕結果，具體原因仍須在畫面確認。英文與中文的 fallback 可能不同，兩種語系要各留自己的證據。
- **390px 窄視窗仍漏掉3px溢出**：同時記錄 `innerWidth`、`document.documentElement.clientWidth` 與 `scrollWidth`。經典捲軸可使390px viewport只有375px可用寬；document要以同元素clientWidth判斷。表格與導覽的內部水平捲動另看overflow祖先，保持合法scroll容器。用 `--scrollbars classic` 重播桌機縮窄視窗，`--height 844` 固定原驗收高度；這只作用測試browser context，不改OS設定。
- **CSS 都寫Noto Sans TC，實際字寬卻不同**：測量先等 `document.fonts.ready` 與兩個paint frames。報告中的declared font-family是宣告，FontFaceSet是註冊/載入狀態，platformFonts則只是代表文字節點的實際字型採樣；讀不到時保留unavailable與原因。依PM實際字型條件補查，不把宣告或 `fonts.check()` 當作已使用該字型的證據。

在含Playwright依賴的子專案目錄執行，例如英文窄視窗；把route換成本任務已確認的直接頁面與有效fixture：

```bash
node <daodao-root>/plugin/skills/develop/references/layout-probe.mjs \
  --base https://app-dev.daodao.so \
  --routes /en/settings \
  --locale en-US --widths 390 --height 844 --scrollbars classic \
  --out ./evidence/layout-en-classic
```

需登入的頁面沿用既有dev-login與cookie準備方式。其他語系給其對應route與locale，桌機尺寸另行執行並保留原報告。探針只驗實際量到的語系/畫面與幾何；業務操作、錯誤文案與PM正式驗收仍各自留證據。

### admin-ui

- **驗完 product 再驗 admin-ui，admin 被踢回登入頁**：localhost 的 cookie 不分 port，product 留下的一般用戶 `auth_token` 會一起送到 admin-ui 代理的 server，而 server 讀 cookie 優先於 Bearer，`/auth/me` 回非 admin。驗 admin 前先把 `document.cookie` 的 `auth_token` 換成 admin token。（#218）
- **要用真實後台 UI 打本機 worktree 的 server**：admin-ui 的 vite 會把 `/daodao-server/*` proxy 到 `SERVER_DEV_URL`。`SERVER_DEV_URL=http://localhost:<server port> npx vite --port <port>`；登入用 `localStorage.setItem('daodao_admin_token', <dev-login token>)`，帳號用 SuperAdmin（pg-dev 的 `users.role_id=6`）。（#236）

### 核心旅程矩陣實跑

- **前端完整鏡射 server 規則，錯誤路徑發不出請求**：browser 列寫「未發請求」，另加同輸入的 curl 列證明 server 回 400。要驗「server 錯誤訊息有沒有顯示在畫面」，用「另一端已改」情境：先用 curl 封存／刪除，再從還沒重整的畫面操作，看 409／404 toast。（#189）
- **toast 截不到**：sonner toast 只活 4 秒。`playwright_click` 後下一個呼叫立刻 `playwright_screenshot`；備援是 evaluate 抓 `[data-sonner-toast]` 的文字。（#189）
- **DELETE 回 204 時 `playwright_assert_response` 直接 throw**：204 沒有 body。狀態碼改從 `notes/server-dev.log` 的 `Request completed` 撈。（#189）
- **驗證途中 `ERR_CONNECTION_REFUSED`**：本機 server 可能被其他 session 的 pkill 收掉。先 `lsof -iTCP:<port>` 確認，重啟後只重跑受影響的列。（#218）

### 寄信行為

- **要驗「寄出的信內容真的變了」**：`email.config.ts` 的 SMTP 寫死 `service: 'gmail'`，指不到 mailpit。在 server worktree 內放一支小 harness（例如 `.verify-<n>/send.ts`），在 import `email.service` **之前**覆寫 `nodemailer.createTransport`，把 `sendMail` 的 mailOptions（含最終 HTML）存檔；用 `npx ts-node --transpile-only -r tsconfig-paths/register` 跑。報告寫明「只有 SMTP socket 是替換的」；驗完刪掉 harness。測試信只寄既有帳號。（#236）
- **在後台編輯器改過的 DB 內容，復原後要回讀比對**：CodeMirror 會自動補結尾標籤，刪掉自己加的字串不等於復原。比對 `length(body)` 與原值。（#236）

### 資料庫

- **要下會回真值的 SQL**：`daodao-pg-dev` MCP 會遮罩 `external_id`、`user_id` 等欄位，連一般整數 FK（如 `cohort_enrollments.user_id`）都會換成假值，而且每次不一致。統計、篩選用 MCP 沒問題；要拿 ID 去鑄 token 或核對身分，改用 `docker exec -i pg-dev psql -U daodao -d daodao -At -c "select …"`（本機沒裝 psql，role 是 `daodao` 不是 `postgres`），或在 server 目錄用 `new PrismaClient()` 查。
- **手插測試資料時間差 8 小時**：`comments.created_at` 是 timestamp without time zone、實際存 UTC，插入時用 UTC。`practice_checkins.mood` 有 CHECK：`give_up|frustrated|bored|neutral|good|happy`。
- **dev 有的表沒有 prod 有的資料（或反過來）**：`daodao-storage/schema/*.sql` 的 seed 只在容器第一次 init 時跑一次，之後加進 seed 檔的資料不會補到既有 DB。補資料寫成 idempotent SQL 用 psql 跑；`resources` 只有 `external_id` 有 unique，`ON CONFLICT DO NOTHING` 對它無效，改用 `WHERE NOT EXISTS (… url …)`。追蹤式 migration 在 `migrate/sql/`。

## 發 PR（Phase 4）

- **`gh pr create` 報 `API rate limit already exceeded`，但 `gh api rate_limit` 顯示額度還有**：GraphQL 的二級限流，REST 正常。改用 `gh api repos/<owner>/<repo>/pulls -X POST -f title=… -f head=… -f base=… -F body=@<file>`。這樣不會觸發 `pre-pr-gate.sh`，要在該 repo worktree 內手動跑一次（靜默＝通過）：
  ```bash
  CLAUDE_TOOL_INPUT="$(jq -nc --arg c 'gh pr create --base dev --body-file <body file>' '{command:$c}')" \
  CLAUDE_WORKING_DIRECTORY="$(pwd)" bash <daodao root>/plugin/hooks/pre-pr-gate.sh
  ```
  issue comment 同樣走 `gh api …/issues/<n>/comments -X POST -F body=@<file>`。（#218）
- **PR 開的時候閘門過了，之後 push 才被 CI `pr-evidence-gate` 擋**：CI 每次 push 都用 main 上最新的規則重讀 PR body。f2e#1126、server#588 在 PR #400 加入「讀取權限驗證：適用／不適用：<原因>」之前開，之後 push 就紅了。`pre-pr-gate.sh` 現在會在 `git push`、`gh pr ready` 前抓既有 PR 的 body 重跑閘門 5，`gh pr edit --body/--body-file` 則檢查新 body；被擋就用 `gh pr edit <n> --body-file <檔>` 補上宣告再 push。（#324）
- **CI `pr-evidence-gate` 報「旅程「156px」缺「正常」列」這類怪名字**：閘門把「## 驗證證據」底下的每一張表都當成核心旅程矩陣解析。改前改後對照、量測表等其他表格放到別的段落（例如「## 改前改後」），驗證證據段只留旅程矩陣。改 body 用 `gh pr edit <n> --body-file <檔>`，CI 會自動重跑。（#577）
- **`pre-pr-gate.sh` 說「--body-file 指向的檔案找不到」但檔案明明在**：hook 不在你的 shell cwd 解析相對路徑。`gh pr create --body-file` 一律給絕對路徑。（#577）
- **storage 加表或刪表後，server 每個 PR 的「Compare SQL ↔ Prisma schemas」都紅**：`src/scripts/check-schema-drift.ts` 讀 storage **dev** 的 schema 比對 Prisma，storage 先 merge、server 還沒有對應 model 就會整排紅（storage#297 加 `audit_logs`）。順序是先 merge server 的 PR（補 Prisma model，或在 `.schema-drift-ignore.json` 加一筆），再 merge storage。（#324）
- **刪測試需要的 `.test-integrity-review.json` 回條**：回條綁定那一次的測試 diff，留在 main 會擋下之後每個 PR 的 `test-integrity` required check。改了任何測試檔就重算 digest，PR 一 merge 就刪。完整流程見 root 的 `scripts/check-test-integrity.md`。
- **worktree 共用 metadata（任務資料夾是複製別的任務建的）**：兩個 checkout 的 `.git` 指向同一份 metadata 時，HEAD／index 會互相覆蓋，而 `git worktree remove` 會刪掉那份 metadata，連帶弄壞另一個（2026-10-10 移除 240、290 弄壞 233、214）。開新任務時用 `git worktree add`，不要複製舊任務資料夾。移除前跑 `pnpm -s tsx bin/pipeline/worktree-audit.ts`，回報 `shared`／`copied` 就停。已壞掉的修法：重建 metadata 目錄（`commondir` 寫 `../..`、`gitdir` 寫該 checkout 的 `.git` 絕對路徑、`HEAD` 寫對應 PR head sha，必要時 `git fetch origin pull/<n>/head` 補物件），再 `git reset -q` 只重建 index、不動工作檔案，最後比對 PR head 確認沒有遺失修改。
- **origin/dev 的測試本來就有紅的**：開工時先在 `origin/dev` 跑一次會受影響的測試，結果存成 `$TASK/evidence/baseline-test.txt`；之後只看這次新增的失敗。會時好時壞的測試跑兩次再判斷。不先存基準，就分不出紅燈是自己弄的還是原本就有。（task 189、154、281）
- **Prisma 報「Must call super constructor in derived class」**：先懷疑 `select` 了不存在的欄位，不是 class 繼承出錯。例如 `users` 表沒有 `name`，只有 `nickname`（`daodao-server` `prisma/schema.prisma` 的 `model users`）。（task 189、140）
- **讀 API 錯誤訊息**：server 回的錯誤長這樣：`{ success: false, error: { message } }`。前端用 `packages/api/src/errors.ts` 的 `apiErrorFromBody` 解析，不要直接讀 `response.error.message`。表單送出失敗時保留使用者輸入，不要清空。（task 154、353、188、377、383）
- **權限查詢失敗不等於沒權限**：燈塔權限 API 失敗時 middleware 會導到 `/lighthouse/access-required?reason=unavailable`。這時要顯示「暫時無法確認」的錯誤文案和重試，不能顯示「沒開通」。其他需要權限判斷的頁面也一樣，要把「查詢失敗」和「沒權限」分成兩種狀態。（#384、#354）
- **後台建立共同挑戰回「此組織目前已停權」**：共用的測試組織被停權了，不是功能壞掉。建立前先在後台確認組織狀態；停權時改用「lighthouse test」組織，或請 admin 恢復。（#179、#180、#295）

## GitHub 組織設定與帳務

- **public repo 切成 private 後，整個組織的 Actions 都跑不起來，錯誤是 `account is locked due to a billing issue`**：secret scanning、push protection、code scanning 在 public repo 免費，切成 private 後設定會留著，變成按 active committer 計費的 Advanced Security。組織沒有付款方式時，GitHub 收不到錢就鎖帳務，連 public repo 的 job 也不會啟動（2026-11-07 daodao-server 被切回 private，產生 $3.80，11/8 起全組織 CI／CD 停擺）。agent 不可自行切可見性：`visibility-change-guard.sh` 會擋 `gh repo edit --visibility` 與 `gh api repos/… -f visibility=/private=`。真的要切時，先請使用者關掉 repo 的 Advanced Security 功能（或改套「Legacy - private/internal repositories」安全設定），再由使用者自己用 `! gh repo edit …` 執行。Advanced Security 是 license 計費，Budgets 無法設成到上限就停用，只能收通知。被鎖後的解法是在 org 的 Payment information 綁付款方式，預扣驗證通過後就會解鎖。
