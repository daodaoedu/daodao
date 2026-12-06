import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { acceptanceDigest, acceptanceStepLines, lintAcceptanceClosure, lintAcceptanceCoverage, type CarryContext, type EngineeringEvidence, type PmReport } from "../acceptance-coverage.js";

const fixture = (name: string) => readFileSync(resolve("bin/pipeline/__tests__/fixtures/acceptance", name), "utf8");

// #567 的真實紀錄：第一輪 PM 驗過 AC-01、02、03、06、08，AC-04、05 因缺資料 BLOCKED；
// 第二輪只補驗 AC-04、05 且都 PASS，但整卡仍被判 BLOCKED，因為其餘 AC 沒有重驗。
const issueUrl = "https://github.com/daodaoedu/daodao/issues/567";
const issueApi = "https://api.github.com/repos/daodaoedu/daodao/issues/567";
const source = { url: issueUrl, body: fixture("567-issue.md") };
const realHandoff2 = fixture("567-handoff-2.md");
const report1: PmReport = { id: 7346416927, issue_url: issueApi, user: { login: "peggy1213-create" }, created_at: "2026-12-02T13:08:42Z", body: fixture("567-pm-report-1.md") };
const report2: PmReport = { id: 7349597968, issue_url: issueApi, user: { login: "peggy1213-create" }, created_at: "2026-12-02T15:02:22Z", body: fixture("567-pm-report-2.md") };
// 真實值：契約最後編輯於開卡當天；兩個 f2e PR 都在第一份 PM 報告之前合併。
const context = (reports: PmReport[] = [report1], extra: Partial<CarryContext> = {}): CarryContext => ({
  reports, contractEditedAt: "2026-11-25T12:58:11Z",
  mergedPrs: [{ repo: "daodao-f2e", number: 1259, merged_at: "2026-11-25T14:43:15Z" }, { repo: "daodao-f2e", number: 1263, merged_at: "2026-11-25T15:03:50Z" }],
  ...extra,
});

const carried = ["AC-01", "AC-02", "AC-03", "AC-06", "AC-08"];
const handoff = `${realHandoff2}\n- 沿用先前 PM 驗收（2026-12-02 報告已 PASS，這輪不用重驗；覺得需要重看請直接說）：${carried.join("、")}\n`;

// 工程證據是合成的：真實流程中由工程在交接前重跑後留言。
const evidenceBody = (rows: string[]) => `<!-- daodao:engineering-evidence source_sha256=${acceptanceDigest(source.body)} -->\n| AC | 結果 |\n|---|---|\n${rows.map(ac => `| ${ac} | PASS |`).join("\n")}`;
const smoke = 7166572835;
const recheck = 7348000000;
const evidence = (overrides: Record<number, Partial<EngineeringEvidence>> = {}): Record<number, EngineeringEvidence> => ({
  [smoke]: { body: evidenceBody(["AC-07"]), issue_url: issueApi, permission: "admin", created_at: "2026-11-25T15:10:00Z", ...overrides[smoke] },
  [recheck]: { body: evidenceBody(carried), issue_url: issueApi, permission: "admin", created_at: "2026-12-02T14:00:00Z", ...overrides[recheck] },
});

const step = (body: string, number: number) => ({ number, sha256: acceptanceDigest(acceptanceStepLines(body).get(number) ?? "missing") });
const carry = (ac: string) => ({ ac, kind: "prior-pm-pass", reportId: report1.id, unaffected: "這輪只補 dev 測試資料，沒有合併任何程式改動", recheckCommentId: recheck });
const ledger = (body = handoff) => ({
  schemaVersion: 1,
  issue: issueUrl,
  source_sha256: acceptanceDigest(source.body),
  draft_sha256: acceptanceDigest(body),
  scope: "full",
  dispositions: [
    ...carried.map(carry),
    { ac: "AC-04", kind: "pm-steps", steps: [step(body, 1), step(body, 2)] },
    { ac: "AC-05", kind: "pm-steps", steps: [step(body, 2), step(body, 3)] },
    { ac: "AC-07", kind: "engineering-only", commentId: smoke },
  ] as Record<string, unknown>[],
});
const findings = (value = ledger(), reports: PmReport[] = [report1], proof = evidence(), body = handoff, extra: Partial<CarryContext> = {}) => lintAcceptanceCoverage(source, body, value, proof, context(reports, extra)).findings;

describe("carrying an earlier PM PASS into a partial re-acceptance", () => {
  it("covers the whole #567 contract when the untouched ACs carry report 1 and only AC-04/05 are re-tested", () => {
    expect(lintAcceptanceCoverage(source, handoff, ledger(), evidence(), context())).toMatchObject({ findings: [], fullCoverage: true });
  });

  it("rejects the handoff as actually sent: it said 其他 AC 沿用 without naming them", () => {
    expect(findings(ledger(realHandoff2), [report1], evidence(), realHandoff2).join("\n")).toContain("AC-01 must be listed in the handoff");
  });

  it("rejects carrying an AC the PM did not pass: AC-04 was BLOCKED in report 1", () => {
    const body = handoff.replace("AC-08\n", "AC-08、AC-04\n");
    expect(body).not.toBe(handoff);
    const value = ledger(body);
    value.dispositions = value.dispositions.map(item => item.ac === "AC-04" ? carry("AC-04") : item);
    expect(findings(value, [report1], evidence({ [recheck]: { body: evidenceBody([...carried, "AC-04"]) } }), body))
      .toEqual(["AC-04 has no complete PASS rows in prior PM report 7346416927"]);
  });

  it("rejects a prior report that was not fetched, is not from the PM, or belongs to another issue", () => {
    expect(findings(ledger(), []).join("\n")).toContain("AC-01 prior PASS needs a fetched PM report on this issue");
    expect(findings(ledger(), [{ ...report1, user: { login: "vincentxuu" } }]).join("\n")).toContain("AC-01 prior PASS needs a fetched PM report on this issue");
    expect(findings(ledger(), [{ ...report1, issue_url: "https://api.github.com/repos/daodaoedu/daodao/issues/1" }]).join("\n")).toContain("AC-01 prior PASS needs a fetched PM report on this issue");
  });

  it("drops a carried PASS once the PM later reports the same AC as not passed", () => {
    // 真實的第二份報告把 AC-01、02、03、06、08 列為 BLOCKED。
    const result = findings(ledger(), [report1, report2]).join("\n");
    for (const ac of carried) expect(result).toContain(`${ac} prior PASS is superseded by a later non-PASS row in PM report 7349597968`);
  });

  it("drops a carried PASS when a later PM report has no readable result table to show what it covered", () => {
    // 之後的報告只用文字寫「AC-01 壞了」而沒有結果表時，無法判斷哪些 AC 被推翻，不能當作沒事。
    const prose: PmReport = { id: report1.id + 1, issue_url: issueApi, user: { login: "peggy1213-create" }, created_at: "2026-12-02T16:00:00Z", body: "<!-- daodao:acceptance-report spec=7348072868 result=FAIL -->\nAC-01 的背景又變回藍色了。" };
    expect(findings(ledger(), [report1, prose]).join("\n")).toContain("AC-01 prior PASS is superseded by a later non-PASS row in PM report 7346416928");
  });

  it("keeps a carried PASS when a later PM report has a result table that does not mention the AC", () => {
    const other: PmReport = { id: report1.id + 1, issue_url: issueApi, user: { login: "peggy1213-create" }, created_at: "2026-12-02T16:00:00Z", body: "<!-- daodao:acceptance-report spec=7348072868 result=BLOCKED -->\n| 步驟／AC | 結果 |\n|---|---|\n| 1／AC-04 | BLOCKED |" };
    expect(findings(ledger(), [report1, other])).toEqual([]);
  });

  it("requires an engineer recheck on this issue with a PASS row for the AC, posted after the prior report", () => {
    const message = "prior PASS needs an engineer recheck bound to original source with a PASS row";
    const { [recheck]: _removed, ...withoutRecheck } = evidence();
    expect(findings(ledger(), [report1], withoutRecheck).join("\n")).toContain(`AC-01 ${message}`);
    expect(findings(ledger(), [report1], evidence({ [recheck]: { body: evidenceBody(["AC-01"]) } })).join("\n")).toContain(`AC-08 ${message}`);
    expect(findings(ledger(), [report1], evidence({ [recheck]: { permission: "read" } })).join("\n")).toContain(`AC-01 ${message}`);
    // 第一份報告之前的冒煙留言不能當成之後的重跑。
    expect(findings(ledger(), [report1], evidence({ [recheck]: { created_at: "2026-11-25T15:10:00Z" } })).join("\n"))
      .toContain("AC-01 engineer recheck must be posted after that report and after the last merged pull request for this issue");
  });

  it("rejects a carry-over when the original contract was edited after the PM tested it, or the edit time is unknown", () => {
    expect(findings(ledger(), [report1], evidence(), handoff, { contractEditedAt: "2026-12-02T13:30:00Z" }).join("\n")).toContain("AC-01 prior PASS predates an edit to the original contract; the PM must re-test it");
    expect(findings(ledger(), [report1], evidence(), handoff, { contractEditedAt: undefined }).join("\n")).toContain("AC-01 prior PASS cannot be carried: the original contract's edit time was not fetched");
    expect(findings(ledger(), [report1], evidence(), handoff, { contractEditedAt: null })).toEqual([]);
  });

  it("makes the reason name every pull request merged after the prior report, and the recheck come after the last one", () => {
    const fix = { repo: "daodao-f2e", number: 1270, merged_at: "2026-12-02T13:40:00Z" };
    const mergedPrs = [...context().mergedPrs!, fix];
    expect(findings(ledger(), [report1], evidence(), handoff, { mergedPrs }).join("\n")).toContain("AC-01 carry-over reason must say why daodao-f2e#1270, merged after that report, does not affect it");
    const named = ledger();
    named.dispositions = named.dispositions.map(item => item.kind === "prior-pm-pass" ? { ...item, unaffected: "daodao-f2e#1270 只改活動頁的費用篩選資料查詢，沒有碰這條涉及的頁首與背景" } : item);
    expect(findings(named, [report1], evidence(), handoff, { mergedPrs })).toEqual([]);
    // 重跑早於那個 PR 合併：重跑時還沒有這個改動。
    expect(findings(named, [report1], evidence({ [recheck]: { created_at: "2026-12-02T13:20:00Z" } }), handoff, { mergedPrs }).join("\n"))
      .toContain("AC-01 engineer recheck must be posted after that report and after the last merged pull request for this issue");
    expect(findings(named, [report1], evidence(), handoff, { mergedPrs: undefined }).join("\n")).toContain("AC-01 prior PASS cannot be carried: merged pull requests for this issue were not fetched");
  });

  it("rejects a carry-over with no stated reason why later changes did not affect it", () => {
    const value = ledger();
    value.dispositions = value.dispositions.map(item => item.ac === "AC-01" ? { ...item, unaffected: "沒影響" } : item);
    expect(findings(value).join("\n")).toContain("coverage schema invalid");
  });
});

describe("closing #567 after a partial re-acceptance", () => {
  const spec = { id: 7348072868, body: handoff };
  // 第二份報告的實測列（AC-04、05 全部 PASS）保留原文；拿掉「其餘 AC 待補」那一列並改成整體 PASS，
  // 代表 PM 在沿用規則下會交出的報告。
  const passReport: PmReport = {
    ...report2,
    body: report2.body.replace("result=BLOCKED", "result=PASS").split("\n").filter(line => !line.startsWith("| AC-01、AC-02、AC-03、AC-06、AC-08 |")).join("\n"),
  };
  const close = (report: PmReport, value = ledger()) => lintAcceptanceClosure(source, handoff, value, report, spec, { reportId: report.id, specId: spec.id }, evidence(), context([report1, report]));

  it("is closure-ready when the PM passes the re-tested ACs and the rest carry report 1", () => {
    expect(passReport.body).not.toBe(report2.body);
    expect(close(passReport)).toEqual([]);
  });

  it("stays open with the report the PM actually wrote, which marks the carried ACs BLOCKED", () => {
    const result = close(report2).join("\n");
    expect(result).toContain("PM report must PASS this exact spec");
    expect(result).toContain("AC-01 carried-over PASS is contradicted by this PM report");
  });

  it("stays open when a re-tested AC has no PASS row, even though the others are carried", () => {
    const missing = { ...passReport, body: passReport.body.split("\n").filter(line => !line.includes("AC-05")).join("\n") };
    expect(close(missing)).toContain("AC-05 has no complete PM PASS rows");
  });

  it("the CLI reads the prior report and the recheck from GitHub instead of trusting the local coverage file", () => {
    const run = (comments: PmReport[]) => {
      const dir = mkdtempSync(join(tmpdir(), "acceptance-carryover-cli-"));
      try {
        writeFileSync(join(dir, "draft.md"), handoff);
        writeFileSync(join(dir, "coverage.json"), JSON.stringify(ledger()));
        const proof = evidence();
        const byId: Record<string, unknown> = {
          [spec.id]: { id: spec.id, body: handoff },
          [passReport.id]: passReport,
          [smoke]: { ...proof[smoke], user: { login: "vincentxuu" } },
          [recheck]: { ...proof[recheck], user: { login: "vincentxuu" } },
        };
        const list = [{ id: spec.id, created_at: "2026-12-02T14:09:00Z", body: handoff }, ...comments];
        writeFileSync(join(dir, "gh"), `#!/usr/bin/env node
const a=process.argv.slice(2); const byId=${JSON.stringify(byId)};
if(a[0]==='issue') process.stdout.write(JSON.stringify(${JSON.stringify(source)}));
else if(a[1]==='graphql') process.stdout.write(JSON.stringify({data:{repository:{issue:{lastEditedAt:'2026-11-25T12:58:11Z'}}}}));
else if(a[1].includes('/timeline')) process.stdout.write(JSON.stringify([[{event:'cross-referenced',source:{issue:{number:1259,repository:{name:'daodao-f2e'},pull_request:{merged_at:'2026-11-25T14:43:15Z'}}}},{event:'cross-referenced',source:{issue:{number:570,repository:{name:'daodao'}}}}]]));
else if(a[1].includes('?per_page=')) process.stdout.write(JSON.stringify([${JSON.stringify(list)}]));
else if(a[1].includes('/collaborators/')) process.stdout.write(JSON.stringify({permission:'admin'}));
else { const id=a[1].split('/').pop(); if(!byId[id]) process.exit(2); process.stdout.write(JSON.stringify(byId[id])); }
`, { mode: 0o755 });
        return spawnSync(process.execPath, ["--import", "tsx", resolve("bin/pipeline/acceptance-lint.ts"), join(dir, "draft.md"), "--no-locale", "--issue", "567", "--coverage", join(dir, "coverage.json"), "--report-comment", String(passReport.id)], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
      } finally { rmSync(dir, { recursive: true }); }
    };
    const ready = run([report1, passReport]);
    // 當年的標題「重新請驗收」過不了現在的文案檢查，所以整體 exit 1；這裡只看覆蓋與結案檢查有沒有 finding。
    expect(ready.stderr).toContain("[pm-heading-missing]");
    expect(ready.stderr).not.toContain("[acceptance-coverage]");
    // GitHub 上讀不到第一份報告時，本機 coverage 檔自稱沿用不算數。
    const missing = run([passReport]);
    expect(missing.stderr).toContain("AC-01 prior PASS needs a fetched PM report on this issue");
  });

  it("without carry-over the same PASS report cannot close the card", () => {
    const value = ledger();
    value.scope = "partial";
    value.dispositions = value.dispositions.map(item => item.kind === "prior-pm-pass" ? { ac: item.ac, kind: "pending", reason: "本輪未列步驟" } : item);
    expect(close(passReport, value)).toContain("partial or incomplete coverage cannot close the issue");
  });
});
