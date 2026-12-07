/**
 * Lint for the 「請驗收」 hand-off comment (plugin/templates/issue-status-comment.md).
 *
 * PM steps must be things the PM can do and see on screen. API payloads / read-backs,
 * regression tests, CI and logs belong in the 「工程證據（已驗，PM 不需重做）」 block —
 * #370 and #358 were bounced as BLOCKED because the PM was asked for PUT bodies,
 * GET read-backs and regression test output. #293 sent the PM to a raw API URL.
 */

export type AcceptanceLintFinding = { line: number; rule: string; message: string };

/** Terms that never belong in PM steps. Tested against each step line. */
export const PM_STEP_FORBIDDEN: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "HTTP 方法", re: /\b(?:GET|PUT|POST|PATCH|DELETE)\b/ },
  { label: "API", re: /\bAPI\b|\bendpoints?\b|端點|\/api\/|\bPostman\b/i },
  { label: "body", re: /\bbody\b/i },
  // Bare 請求 is product copy (好友請求、加入請求), so only the English word counts here.
  { label: "request", re: /\brequests?\b/i },
  { label: "response", re: /\bresponses?\b|status code|狀態碼|\bHTTP\s*\d{3}\b/i },
  { label: "payload", re: /\bpayload\b|送出內容|回傳的原始資料/i },
  { label: "回讀", re: /回讀|read-?back/i },
  {
    label: "regression test",
    re: /regression|回歸測試|單元測試|unit test|測試輸出|test job|\b(?:pnpm|npm|yarn)\s+(?:run\s+)?test\b|\bvitest\b|\bjest\b|\bpytest\b/i,
  },
  { label: "CI", re: /\bCI\b|GitHub Actions/ },
  { label: "curl", re: /\bcurl\b/i },
  // 「資料庫錯誤」 can be what the PM sees on screen (#179), so only DB／SQL count.
  { label: "DB", re: /\bDB\b|\bSQL\b/ },
  // Devtools for a viewport size is something the PM can do (#163), so only console／network count.
  // "Log in／Log out" are UI labels, not logs.
  { label: "log", re: /\blogs?\b(?![\s-]*(?:in|out)\b)|console|network 分頁|網路請求/i },
  { label: "JSON 欄位", re: /"[A-Za-z_]+"\s*:/ },
];

/**
 * A bare URL running into full-width punctuation: GitHub's autolink swallows the 「，」「。」 into the
 * link, so the PM gets a 404 (memory feedback_github_links_cjk_punct). Markdown links and <url> are fine:
 * the URL stops at the closing `)` or `>` before any punctuation.
 */
const BARE_URL_CJK = /https?:\/\/[^\s<>()\[\]]*?[（）、，。：；！？「」]/;

/** Technical URLs the PM should never be sent to (anywhere outside the engineering block). */
const TECH_URL = /https?:\/\/(?:server-dev\.|server\.|[^\s)]*\/api\/)[^\s)]*/i;

/**
 * The PM's acceptance tool only treats a comment as the spec when the same comment has
 * both this exact heading and the PM mention; otherwise it reports BLOCKED (#245, #346).
 */
const REQUIRED_HEADING = /^## 🙋 請驗收/;
export const PM_MENTION = "@peggy1213-create";

/**
 * Hidden marker the acceptance tool (plugin/skills/test-acceptance) keys on, so it does not have
 * to guess which comment is the spec from visible wording or the author's role.
 */
export const REQUEST_MARKER = "<!-- daodao:acceptance-request -->";
const REQUEST_MARKER_RE = /<!--\s*daodao:acceptance-request\s*-->/;

const ENGINEERING_HEADER =/^(?:\s*[-*]\s*|#{1,6}\s+)\**工程證據/;
const STEPS_HEADER = /^(?:\s*[-*]\s*|#{1,6}\s+)\**驗收步驟/;
/** #141's hand-off had no cleanup line, so the PM could not tell whether to delete the practices it created. */
const CLEANUP_HEADER = /^(?:\s*[-*]\s*|#{1,6}\s+)\**驗完收尾/;
const ACCOUNT_HEADER = /^(?:\s*[-*]\s*|#{1,6}\s+)\**測試帳號/;

/**
 * Accounts the PM cannot sign in with: the PM only has Google login, while fixture accounts
 * (#323, ids 900001–900003, display names 「驗收・組織管理員」 etc.) and QA plus-addresses only work
 * through the engineers' dev-login. 16 BLOCKED reports came from hand-offs naming them (#277, #279).
 * 「島島驗收組織」 alone is fine: the PM's own account can be added to the fixture org.
 */
const PM_UNUSABLE_ACCOUNT: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: "fixture 帳號", re: /fixture|驗收・(?:組織管理員|教練|學員)/i },
  { label: "QA plus 別名信箱", re: /\+(?:qa|fixture)[\w-]*@|[\w.]+\+[\w-]+@/i },
  { label: "dev-login", re: /dev-?login/i },
  { label: "fixture 帳號 ID", re: /\b9000\d\d\b/ },
];

/** Numbered step: `1. x`, `1.x`, `1、x`, `1) x`. */
const STEP_LINE = /^\s*\d+[.)、．]\s*\S/;

/** 「」 normally wraps on-screen copy; keep its content when it smuggles in HTTP / URL paths. */
const QUOTED_TECH = /\b(?:GET|PUT|POST|PATCH|DELETE)\b|\/|\bcurl\b|\bbody\b/i;

/** A line that starts a new top-level item (ends the current section). */
function isTopLevelBoundary(line: string): boolean {
  if (/^\s+\S/.test(line)) return false; // indented → still inside
  if (line.trim() === "") return false;
  if (STEP_LINE.test(line)) return false; // non-indented numbered step
  return true;
}

/** Line indexes belonging to the section whose header line matches `header`. */
function sectionLines(lines: string[], header: RegExp): { headerIdx: number; idx: number[] } | null {
  const headerIdx = lines.findIndex((l) => header.test(l));
  if (headerIdx < 0) return null;
  const idx: number[] = [];
  const isHeading = /^#{1,6}\s/.test(lines[headerIdx]);
  for (let i = headerIdx + 1; i < lines.length; i++) {
    // Heading-style section runs to the next heading or the ✅／❌ footer; bullet-style to the next top-level line.
    if (isHeading ? /^(?:#{1,6}\s|[✅❌])/.test(lines[i]) : isTopLevelBoundary(lines[i])) break;
    idx.push(i);
  }
  return { headerIdx, idx };
}

/**
 * #395 specified only 「手機寬度」. Check the PM's numbered step itself, not the
 * engineering evidence or a preceding desktop step. This checks written prerequisites,
 * not whether the browser was actually resized or the assertions were performed.
 */
function hasMobileWithoutViewport(step: string): boolean {
  const text = step.replace(/「[^」]*」/g, "").replace(/\*\*/g, "");
  const pair = /(?<!\d)[1-9]\d*\s*(?:px)?\s*[×xX]\s*[1-9]\d*(?!\d)(?:\s*(?:CSS\s*)?px)?/i;
  const named = /(?:寬(?:度)?|width)\s*(?:設為|為|[:：=])?\s*[1-9]\d*\s*(?:px)?[，,、\s]*(?:高(?:度)?|height)\s*(?:設為|為|[:：=])?\s*[1-9]\d*\s*(?:px)?/i;
  let requiresMobile = false;
  for (const match of text.matchAll(/手機|行動版|響應式|\bmobile\b|\bresponsive\b/gi)) {
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index + match[0].length);
    // Exclusions are narrow: 「手機不需登入」 still requests mobile testing.
    if (/(?:不驗|不測|(?:不需(?:要)?|無需|不用|不必)(?:驗收?|驗證|測試)?|略過|排除)(?:使用|用|再|進行)?$/.test(before) ||
        /^(?:版|尺寸|檢視)?(?:(?:不需(?:要)?|無需|不用|不必)(?:重測|驗收|驗證|測試)|不(?:驗收|測試|重測)|不適用|由工程(?:驗|提供))/.test(after)) continue;
    requiresMobile = true;
    // A later desktop clause cannot supply the missing mobile dimensions.
    const mobileClause = after.split(/桌面|\bdesktop\b/i)[0];
    if (pair.test(mobileClause) || named.test(mobileClause)) return false;
    // Also allow 「設390×866（手機）」, without borrowing a desktop-labelled pair.
    const precedingClause = before.split(/[。；;\n]/).at(-1) ?? "";
    if (!/桌面|\bdesktop\b/i.test(precedingClause) &&
        new RegExp(`${pair.source}[\\s（(]*$`, "i").test(precedingClause)) return false;
  }
  return requiresMobile;
}

/**
 * Lint one comment body. Only the part from the 「請驗收」 heading onwards is checked when
 * present (smoke tables posted in the same comment may legitimately mention PUT/GET).
 * Returned line numbers are 1-based relative to the full body.
 */
export function lintAcceptanceComment(body: string): AcceptanceLintFinding[] {
  const all = body.replace(/\r\n/g, "\n").split("\n");
  const start = Math.max(0, all.findIndex((l) => /^#{1,6}\s.*請驗收/.test(l)));
  const lines = all.slice(start);
  const at = (i: number) => start + i + 1;
  const findings: AcceptanceLintFinding[] = [];

  const headingIdx = all.findIndex((l) => REQUIRED_HEADING.test(l));
  if (headingIdx < 0) {
    findings.push({
      line: 1,
      rule: "pm-heading-missing",
      message: "缺標題「## 🙋 請驗收：<功能一句話>」：PM 驗收工具只認這個標題，沒有會判 BLOCKED（#245、#346）",
    });
  }
  if (!body.includes(PM_MENTION)) {
    findings.push({
      line: headingIdx >= 0 ? headingIdx + 1 : 1,
      rule: "pm-mention-missing",
      message: `缺「${PM_MENTION}」：PM 驗收工具要求同一則留言同時有請驗收標題與這個標記，沒有會判 BLOCKED（#245、#346）`,
    });
  }

  if (!REQUEST_MARKER_RE.test(body)) {
    findings.push({
      line: 1,
      rule: "request-marker-missing",
      message: `缺隱藏標記「${REQUEST_MARKER}」：PM 驗收工具（test-acceptance）靠它找出這則請驗收留言，放在留言第一行`,
    });
  }

  const steps =sectionLines(lines, STEPS_HEADER);
  const stepIdx = steps ? steps.idx.filter((i) => STEP_LINE.test(lines[i])) : [];
  if (!steps || stepIdx.length === 0) {
    findings.push({
      line: steps ? at(steps.headerIdx) : at(0),
      rule: "steps-missing",
      message: "找不到「驗收步驟」或底下沒有編號步驟",
    });
  }

  if (steps) {
    for (let n = 0; n < stepIdx.length; n++) {
      const i = stepIdx[n];
      const end = stepIdx[n + 1] ?? ((steps.idx.at(-1) ?? i) + 1);
      if (hasMobileWithoutViewport(lines.slice(i, end).join("\n"))) {
        findings.push({
          line: at(i),
          rule: "mobile-viewport-missing",
          message: "手機／響應式驗收缺明確視窗尺寸：在同一編號步驟寫出手機寬×高（例如390×866 CSS px，或寬度390、高度866）；不能沿用桌面尺寸或工程證據（#395）",
        });
      }
    }
    // The header line itself counts too (`- 驗收步驟：用 PUT 送出…`).
    for (const i of [steps.headerIdx, ...steps.idx]) {
      // Text inside 「」 is on-screen copy the PM reads (e.g. #292's error「請求資料格式錯誤」), not an instruction.
      const text = lines[i].replace(/「([^」]*)」/g, (q, inner: string) => (QUOTED_TECH.test(inner) ? q : "「」"));
      for (const { label, re } of PM_STEP_FORBIDDEN) {
        const m = text.match(re);
        if (m) {
          findings.push({
            line: at(i),
            rule: "pm-step-technical",
            message: `PM 驗收步驟出現「${m[0]}」（${label}）：PM 步驟只寫畫面上的操作與預期，API／測試／log 移到「工程證據（已驗，PM 不需重做）」`,
          });
        }
      }
    }
  }

  const eng = sectionLines(lines, ENGINEERING_HEADER);
  if (!eng) {
    findings.push({
      line: at(0),
      rule: "engineering-evidence-missing",
      message:
        "缺「工程證據（已驗，PM 不需重做）」區塊：列出 API 回讀、regression test 等工程證據連結，沒有就寫 none，讓 PM 知道哪些不必自己驗",
    });
  }

  if (!lines.some((l) => CLEANUP_HEADER.test(l))) {
    findings.push({
      line: at(0),
      rule: "cleanup-missing",
      message: "缺「驗完收尾」：寫出驗收建立的資料要刪除、封存或保留，不會建立資料就寫 none（#141 PM 不知道要不要刪測試實踐）",
    });
  }

  const account = sectionLines(lines, ACCOUNT_HEADER);
  if (account) {
    for (const i of [account.headerIdx, ...account.idx]) {
      for (const { label, re } of PM_UNUSABLE_ACCOUNT) {
        const m = lines[i].match(re);
        if (m) {
          findings.push({
            line: at(i),
            rule: "pm-account-unusable",
            message: `測試帳號出現「${m[0]}」（${label}）：PM 只能 Google 登入，用不了 fixture 帳號與 dev-login。改寫成 PM 的 admin／一般使用者測試帳號；需要團主、團友身分就先把 PM 帳號加進組織或場次，並寫明加在哪裡（#277、#279）`,
          });
        }
      }
    }
  }

  lines.forEach((text, i) => {
    // `code` spans are not autolinked, so a URL inside backticks is safe
    const m = text.replace(/`[^`]*`/g, "").match(BARE_URL_CJK);
    if (m) {
      findings.push({
        line: at(i),
        rule: "bare-url-cjk-punct",
        message: `裸網址後面直接接全形標點（${m[0].slice(-1)}）：GitHub 會把標點吃進連結，PM 點了是 404。改成 [說明文字](網址)`,
      });
    }
  });

  const engSet = new Set(eng ? [eng.headerIdx, ...eng.idx] : []);
  lines.forEach((text, i) => {
    if (engSet.has(i)) return;
    const m = text.match(TECH_URL);
    if (m) {
      findings.push({
        line: at(i),
        rule: "pm-technical-url",
        message: `給 PM 的段落出現技術網址 ${m[0]}：只給畫面網址，API 網址放工程證據`,
      });
    }
  });

  return findings;
}

/**
 * Warnings (not errors): text quoted with 「」 in the PM steps should be on-screen copy that exists in
 * the f2e locale files. Hand-offs quoting stale or mistyped copy sent the PM chasing text that never
 * appears (#279「本期參與者」, #182, #369). Quotes can also be user input (a practice name the step
 * types in), so this only warns.
 *
 * @param localeValues every string value from the zh-TW locale JSON files
 */
export function lintQuotedCopy(body: string, localeValues: string[]): AcceptanceLintFinding[] {
  const all = body.replace(/\r\n/g, "\n").split("\n");
  const start = Math.max(0, all.findIndex((l) => /^#{1,6}\s.*請驗收/.test(l)));
  const lines = all.slice(start);
  const steps = sectionLines(lines, STEPS_HEADER);
  if (!steps || localeValues.length === 0) return [];
  // ICU placeholders ({count}, {name}) stand for any text, so 「已排入 3 封邀請信」 matches 「已排入 {count} 封邀請信」
  // Anchored, and only for values with real literal text: a bare 「{count}」 would otherwise match every quote
  const patterns = localeValues
    .filter((v) => /\{[^}]+\}/.test(v) && v.replace(/\{[^}]+\}/g, "").trim().length >= 2)
    .map((v) => new RegExp(`^${v.split(/\{[^}]+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+?")}$`));
  const found = (q: string) => localeValues.some((v) => v.includes(q)) || patterns.some((re) => re.test(q));
  const findings: AcceptanceLintFinding[] = [];
  for (const i of [steps.headerIdx, ...steps.idx]) {
    for (const m of lines[i].matchAll(/「([^」]{2,})」/g)) {
      const q = m[1].trim();
      // URLs, paths and long free text are not single UI strings
      if (/https?:|\/|`/.test(q) || q.length > 60) continue;
      // A quote may join several UI strings with … (「請求資料格式錯誤（主旨：…500 characters）」); check each piece
      const pieces = q.split(/[…⋯]+/).map((p) => p.trim()).filter((p) => p.length >= 2);
      const missing = pieces.filter((p) => !found(p));
      if (missing.length) {
        findings.push({
          line: start + i + 1,
          rule: "quoted-copy-not-in-locale",
          message: `步驟引用的文案「${missing.join("…")}」在 f2e zh-TW locale 找不到：確認是畫面上的實際文字（不是舊文案或打錯）；若是使用者輸入的內容可以忽略`,
        });
      }
    }
  }
  return findings;
}

export type HandoffComment = { body: string; url: string; author?: string; createdAt: string };
export type HandoffCheck = { problems: string[]; warnings: string[] };

const REPORT_MARKER_RE = /<!--\s*daodao:acceptance-report\b/;
/** 交接意圖：「請驗收」「請 PM 驗收」「重新請驗收」；「請驗收留言」「請驗收步驟」是在提舊留言，不算新交接 */
const HANDOFF_INTENT_RE = /請\s*(?:PM\s*|幫忙\s*)?驗收(?!\s*(?:留言|步驟))/;
/** PM 驗收工具要同一則留言同時有標記與 @PM 才會照著驗（#245、#346）；其餘文字規則交給 acceptance-lint */
const BLOCKING_RULES = new Set(["request-marker-missing", "pm-mention-missing"]);

/**
 * `board.ts set <n> acceptance` 的關卡：PM 驗收工具（test-acceptance）只讀最新一則帶標記的請驗收留言，
 * 最新那則不合格時不會退回去用舊的。2026-12-07 #614、#615 手寫「請 PM 驗收」後直接移卡，
 * PM 一開始驗收就被判 BLOCKED；這裡在移卡前先擋下。
 * problems 非空就不能移；warnings 是 acceptance-lint 其他文字規則，只提醒（帶標記的重驗留言，如 #567
 * 「重新請驗收」標題，PM 已照常驗收過）。
 */
export function checkAcceptanceHandoff(
  comments: readonly HandoffComment[],
  labels: readonly string[],
  engineeringLabel = "acceptance:engineering",
  pmLogin = "peggy1213-create"
): HandoffCheck {
  if (labels.includes(engineeringLabel)) {
    return {
      problems: [`卡片掛 ${engineeringLabel}：工程驗收卡冒煙通過後留證據並關 issue，不進 Acceptance（見 move-board-card「誰驗收」）`],
      warnings: [],
    };
  }
  const handoffs = [...comments]
    .filter((c) => c.author !== pmLogin && !REPORT_MARKER_RE.test(c.body))
    .filter((c) => REQUEST_MARKER_RE.test(c.body) || HANDOFF_INTENT_RE.test(c.body))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const latest = handoffs.at(-1);
  if (!latest) {
    return {
      problems: [
        `找不到請驗收留言：先依 verify-deploy 用 plugin/templates/issue-status-comment.md「交給 PM 驗收」範本發留言（第一行 ${REQUEST_MARKER}），並通過 acceptance-lint，再移 Acceptance`,
      ],
      warnings: [],
    };
  }
  const findings = lintAcceptanceComment(latest.body);
  const format = (f: AcceptanceLintFinding) => `  - [${f.rule}] ${f.message}`;
  const blocking = findings.filter((f) => BLOCKING_RULES.has(f.rule));
  const others = findings.filter((f) => !BLOCKING_RULES.has(f.rule));
  if (blocking.length) {
    return {
      problems: [
        `最新的請驗收留言 ${latest.url} 不符合範本，PM 驗收工具會直接判 BLOCKED；改用 verify-deploy 重發（舊留言不用刪，工具只讀最新一則帶標記的）：`,
        ...findings.map(format),
      ],
      warnings: [],
    };
  }
  return {
    problems: [],
    warnings: others.length ? [`最新的請驗收留言 ${latest.url} 還有 acceptance-lint 文字問題，請確認：`, ...others.map(format)] : [],
  };
}

/** 移卡後實際會有的標籤：同一次 `set --add-label／--remove-label` 的變更要算進關卡判斷 */
export function labelsAfterChange(
  current: readonly string[],
  add: readonly string[],
  remove: readonly string[]
): string[] {
  return [...new Set([...current.filter((l) => !remove.includes(l)), ...add])];
}

/** `--skip-handoff-check` 必須帶非空白、不是下一個參數的原因；沒帶這個旗標回 null */
export function skipReasonError(argv: readonly string[]): string | null {
  const i = argv.indexOf("--skip-handoff-check");
  if (i < 0) return null;
  const reason = argv[i + 1];
  if (reason === undefined || !reason.trim() || reason.startsWith("--")) {
    return '--skip-handoff-check 需要原因：--skip-handoff-check "<原因>"';
  }
  return null;
}
