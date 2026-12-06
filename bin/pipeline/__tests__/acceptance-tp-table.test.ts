import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptanceDigest, acceptanceStepLines, lintAcceptanceClosure, lintAcceptanceCoverage, requiredAcceptanceIds } from "../acceptance-coverage.js";

const ids = ["TP-01", "TP-02", "TP-03", "TP-04", "TP-05"];
const source = { url: "https://github.com/daodaoedu/daodao/issues/601", body: readFileSync(new URL("./fixtures/acceptance/601-original.md", import.meta.url), "utf8") };
const draft = `<!-- daodao:acceptance-request -->
## 驗收步驟
1. 零模板按鈕停用（TP-01）。
2. 單模板複製完整連結（TP-02）。
3. 多模板選單選取並取得對應連結（TP-03）。
4. 複製拒絕時顯示失敗提示（TP-04）。
5. 雙學員各開兩條連結，只有本人對應表單（TP-05）。
`;
function ledger() { return { schemaVersion: 1, issue: source.url, source_sha256: acceptanceDigest(source.body), draft_sha256: acceptanceDigest(draft), scope: "full", dispositions: ids.map((ac, i) => ({ ac, kind: "pm-steps", steps: [{ number: i + 1, sha256: acceptanceDigest(acceptanceStepLines(draft).get(i + 1) ?? "missing") }] })) }; }
const report = { id: 200, issue_url: "https://api.github.com/repos/daodaoedu/daodao/issues/601", user: { login: "peggy1213-create" }, body: `<!-- daodao:acceptance-report spec=100 result=PASS -->
| TP | 結果 |
|---|---|
| TP-01 | PASS |
| TP-02 | PASS |
| TP-03 | PASS |
| TP-04 | PASS |
| TP-05 | PASS |` };
const closure = (body = report.body, value = ledger()) => lintAcceptanceClosure(source, draft, value, { ...report, body }, { id: 100, body: draft }, { reportId: 200, specId: 100 });

describe("original TP identifiers in a self-contained Required table (#601)", () => {
  it("preserves all five original TP IDs without requiring a different FRD contract", () => {
    expect(requiredAcceptanceIds(source.body)).toEqual(ids);
    expect(lintAcceptanceCoverage(source, draft, ledger())).toEqual({ findings: [], fullCoverage: true, required: ids });
  });
  it.each(["TP", "TP ID", "AC"])("accepts complete actual PM PASS rows with %s header", header => {
    expect(closure(report.body.replace("| TP |", `| ${header} |`))).toEqual([]);
  });
  it("requires each original TP and its exact step mapping", () => {
    const value = ledger(); value.dispositions.pop();
    expect(lintAcceptanceCoverage(source, draft, value).findings).toContain("missing disposition TP-05");
    const wrong = ledger(); wrong.dispositions[4].steps = wrong.dispositions[0].steps;
    expect(lintAcceptanceCoverage(source, draft, wrong).findings.join("\n")).toContain("TP-05 must be explicitly mapped");
  });
  it("does not turn a partial TP plan into closure", () => {
    const value = { ...ledger(), scope: "partial", dispositions: [...ledger().dispositions.slice(0, 4), { ac: "TP-05", kind: "pending", reason: "未驗" }] };
    expect(lintAcceptanceCoverage(source, draft, value)).toMatchObject({ findings: [], fullCoverage: false });
    expect(lintAcceptanceClosure(source, draft, value, report, { id: 100, body: draft }, { reportId: 200, specId: 100 })).toContain("partial or incomplete coverage cannot close the issue");
  });
  it.each(["FAIL", "BLOCKED", "未執行"])("rejects a contradictory TP %s row despite overall PASS", result => {
    expect(closure(report.body + `\n| TP-05 | ${result} |`)).toContain("TP-05 has no complete PM PASS rows");
  });
  it("ignores non-result explanation tables", () => {
    expect(closure(report.body + "\n\n| AC | TP | 說明 |\n|---|---|---|\n| AC-001 | TP-01 | 對應 |")).toEqual([]);
  });
  it.each(["TP-050", "TP-05-extra", "TP-05_hidden"])("rejects suffixed identifier %s in report and step mapping", identifier => {
    expect(closure(report.body.replace("TP-05 |", `${identifier} |`))).toContain("TP-05 has no complete PM PASS rows");
    const changed = draft.replace("TP-05", identifier); const value = ledger(); value.draft_sha256 = acceptanceDigest(changed); value.dispositions[4].steps[0].sha256 = acceptanceDigest(acceptanceStepLines(changed).get(5) ?? "missing");
    expect(lintAcceptanceCoverage(source, changed, value).findings).toContain("TP-05 must be explicitly mapped in PM step 5");
  });
  it("rejects missing rows and matching a longer identifier", () => {
    expect(closure(report.body.replace("| TP-05 | PASS |", ""))).toContain("TP-05 has no complete PM PASS rows");
    expect(closure(report.body.replace("TP-05 |", "TP-050 |"))).toContain("TP-05 has no complete PM PASS rows");
  });
  it.each([
    "TP | 結果\n---|---\nTP-05 | FAIL",
    "| TP | 結果\n|---|---\n| TP-05 | FAIL",
    "TP | 結果 |\n---|---|\nTP-05 | FAIL |",
    "| TP | 結果 |\n|---|---|\nTP-05 | FAIL",
  ])("rejects unsupported outer-pipe or mixed table contradictions: %s", table => {
    expect(closure(report.body + "\n\n" + table)).toContain("TP-05 has no complete PM PASS rows");
  });
  it("rejects duplicate result columns containing PASS and FAIL", () => {
    const body = report.body.replace("| TP | 結果 |", "| TP | 結果 | 結果 |").replace("|---|---|", "|---|---|---|").replaceAll(/\| (TP-\d+) \| PASS \|/g, "| $1 | PASS | FAIL |");
    expect(closure(body)).toContain("TP-05 has no complete PM PASS rows");
  });
  it("rejects ambiguous result tables with two requirement columns", () => {
    const body = report.body.replace("| TP | 結果 |", "| AC | TP | 結果 |").replace("|---|---|", "|---|---|---|").replaceAll(/\| (TP-\d+) \| PASS \|/g, "| $1 | TP-999 | PASS |");
    expect(closure(body).length).toBeGreaterThan(0);
  });
  it("rejects unknown identifier families and duplicate original rows", () => {
    expect(() => requiredAcceptanceIds(source.body.replace("TP-01", "FR-01"))).toThrow();
    expect(() => requiredAcceptanceIds(source.body.replace("TP-02", "TP-01"))).toThrow();
  });
  it("does not bypass formal FR/TP source validation using a v1 TP table", () => {
    const body = source.body + "\n| FR ID | Given／When／Then 摘要 |\n|---|---|\n| FR-001 | 正式FR來源 |\n";
    expect(() => requiredAcceptanceIds(body)).toThrow();
  });
  it.each(["source_sha256", "draft_sha256"] as const)("still rejects stale %s", field => {
    const value = ledger(); value[field] = "0".repeat(64);
    expect(lintAcceptanceCoverage(source, draft, value).fullCoverage).toBe(false);
  });
});
