import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { acceptanceDigest, lintAcceptanceCoverage, lintAcceptanceClosure } from "../acceptance-coverage.js";
const issue = JSON.parse(readFileSync(new URL("./fixtures/fr-tp-576/issue.json", import.meta.url), "utf8"));
const frdBody = readFileSync(new URL("./fixtures/fr-tp-576/frd.md", import.meta.url), "utf8");
import { frdBindingDigest, normalizedFrdText, parseFrContract, passedOriginalRows } from "../acceptance-fr-contract.js";
const frd = { schemaVersion: 1 as const, kind: "reviewed-frd-snapshot" as const, tabId: "t.test", revisionId: "fixture-revision-not-a-native-read", nativeBodySha256: "a".repeat(64), normalizedTextSha256: acceptanceDigest(normalizedFrdText(frdBody)), url: "https://docs.google.com/document/d/1A5uK2dM-zh4eFB3AHTXm_a4n1A_MUjS-ZQiHL5pUKlQ", body: frdBody };
const source = { ...issue, frd };
const draft = "<!-- daodao:acceptance-request -->\n## 驗收步驟\n1. 局部規劃，尚未進行PM驗收。\n";
const frs = Array.from({ length: 27 }, (_, i) => `FR-${String(i + 1).padStart(3, "0")}`);
const tps = [...frdBody.matchAll(/^### (TP-\d{3})（對應 ([^）]+)）$/gm)].map(m => ({ testPointId: m[1], requirementIds: m[2].split("、") }));
function pendingLedger() {
 return { schemaVersion: 2, contractKind: "frd-fr-tp", issue: issue.url, source_sha256: acceptanceDigest(issue.body), draft_sha256: acceptanceDigest(draft), frd: { url: frd.url, tabId: frd.tabId, revisionId: frd.revisionId, nativeBodySha256: frd.nativeBodySha256, normalizedTextSha256: frd.normalizedTextSha256, sha256: acceptanceDigest(frd.body) }, scope: "partial", dispositions: frs.map(requirementId => ({ requirementId, kind: "pending", reason: "Explicitly not yet tested" })), testPoints: tps.map(tp => ({ ...tp, requirementIds: [...tp.requirementIds], kind: "pending", reason: "Original TP conditions retained; not yet tested" })) };
}
describe("original ID layout with synthetic acceptance conditions", () => {
 it("ignores unrelated summary tables outside the acceptance contract", () => {
  const summary = "\n## 歷史比較\n| 需求 | 驗收條件 |\n| --- | --- |\n| 非正式摘要 | 原型 |";
  expect(parseFrContract(issue.body + summary, frd).required).toEqual(frs);
 });
 it("preserves the27 original FR IDs and38 TP mappings using synthetic conditions, without fabricated AC", () => {
  expect(tps).toHaveLength(38);
  const result = lintAcceptanceCoverage(source, draft, pendingLedger());
  expect(result).toEqual({ findings: [], fullCoverage: false, required: frs });
 });
});

const apiIssue = issue.url.replace("https://github.com/", "https://api.github.com/repos/");
const binding = () => frdBindingDigest(issue.body, frd);
const sourceEvidence = () => ({ issue_url: apiIssue, permission: "write", body: `<!-- daodao:frd-source source_sha256=${acceptanceDigest(issue.body)} frd_binding_sha256=${binding()} -->` });
const engineerEvidence = () => ({ issue_url: apiIssue, permission: "write", body: `<!-- daodao:engineering-evidence source_sha256=${acceptanceDigest(issue.body)} frd_binding_sha256=${binding()} -->\n| FR ID | 結果 |\n|---|---|\n| FR-024、FR-025 | PASS |\n\n| TP ID | 結果 |\n|---|---|\n| TP-028、TP-029 | PASS |` });
function completePlan() {
 const lines = tps.filter(tp => !["TP-028", "TP-029"].includes(tp.testPointId)).map((tp, i) => `${i + 1}. 完成原條件並核對預期（${tp.requirementIds.join("、")}；${tp.testPointId}）。`);
 const body = `<!-- daodao:acceptance-request -->\n## 驗收步驟\n${lines.join("\n")}\n`;
 const plan = {
  ...pendingLedger(), scope: "full", draft_sha256: acceptanceDigest(body), frd: { ...pendingLedger().frd, attestationCommentId: 300 },
  dispositions: frs.map(requirementId => ["FR-024", "FR-025"].includes(requirementId) ? { requirementId, kind: "engineering-only", commentId: 400 } : { requirementId, kind: "pm-steps", steps: lines.flatMap((line, i) => line.includes(requirementId) ? [{ number: i + 1, sha256: acceptanceDigest(line) }] : []) }),
  testPoints: tps.map(tp => ["TP-028", "TP-029"].includes(tp.testPointId) ? { ...tp, requirementIds: [...tp.requirementIds], kind: "engineering-only", commentId: 400 } : { ...tp, requirementIds: [...tp.requirementIds], kind: "pm-steps", steps: lines.flatMap((line, i) => line.includes(tp.testPointId) ? [{ number: i + 1, sha256: acceptanceDigest(line) }] : []) }),
 };
 return { body, plan, evidence: { 300: sourceEvidence(), 400: engineerEvidence() } };
}
function pmReport() {
 return { id: 200, user: { login: "peggy1213-create" }, issue_url: apiIssue, body: `<!-- daodao:acceptance-report spec=100 result=PASS -->\n| FR ID | 結果 |\n|---|---|\n${frs.map(id => `| ${id} | PASS |`).join("\n")}\n\n| TP ID | 結果 |\n|---|---|\n${tps.map(tp => `| ${tp.testPointId} | PASS |`).join("\n")}` };
}
const close = (value = completePlan(), report = pmReport(), latest = { reportId: 200, specId: 100 }) => lintAcceptanceClosure(source, value.body, value.plan, report, { id: 100, body: value.body }, latest, value.evidence);

describe("strict original source parsing", () => {
 it("only inherits the exact engineering-only row, not API prose", () => {
  const parsed = parseFrContract(issue.body, frd);
  expect([...parsed.engineeringOnly]).toEqual(["FR-024", "FR-025"]);
  expect(parsed.testPoints.get("TP-033")).toEqual(["FR-017"]);
 });
 it.each([
  (text: string) => text.replace("各列均 Required=yes", "所有條件待確認"),
  (text: string) => text.replace("各列均 Required=yes", "<!-- 各列均 Required=yes -->"),
  (text: string) => text.replace("各列均 Required=yes", "各列均 Required=no"),
  (text: string) => text.replace("FR-001、FR-005、FR-020 |", "FR-001、、FR-020 |"),
  (text: string) => text.replace("FR-001、FR-005、FR-020 |", "FR-001、FR-001、FR-020 |"),
  (text: string) => text.replace("FR-001、FR-005、FR-020 |", "FR-001～FR-005 |"),
  (text: string) => text.replace("|---|---|---|---|", "|---|---|"),
  (text: string) => text.replace("| FR-001、FR-005、FR-020 |", "FR-001、FR-005、FR-020 |"),
  (text: string) => text.replace("| FR-001、FR-005、FR-020 |", "| FR-999、FR-005、FR-020 |"),
  (text: string) => text.replace("| FR-008 |", "| FR-007 |"),
  (text: string) => text + "\n| FR ID | Given／When／Then 摘要 | Repo | 必須證據 |\n",
  (text: string) => "```md\n" + text + "\n```",
  (text: string) => "<!--\n" + text + "\n-->",
  (text: string) => text.replace("## 附錄 A：需求來源", "## 其他說明"),
  (text: string) => text + "\n## 附錄 A：需求來源\n",
  (text: string) => text + "\n[正式需求 FRD duplicate](https://docs.google.com/document/d/other)\n",
 ])("rejects malformed/ambiguous/hidden normative source %#", change => {
  expect(() => parseFrContract(change(issue.body), frd)).toThrow();
 });
 it("cannot redirect the source through a formal-looking link outside the source appendix", () => {
  const fake = "https://docs.google.com/document/d/attacker";
  const modified = issue.body + `\n## 其他說明\n[正式需求 FRD v1.0](${fake})\n`;
  expect(() => parseFrContract(modified, { ...frd, url: fake })).toThrow(/official source/);
  expect(parseFrContract(modified, frd).required).toHaveLength(27);
 });
 it.each([
  (body: string) => body.replace("### TP-038", "### TP-039"),
  (body: string) => body.replace("### TP-038", "### TP-037"),
  (body: string) => body.replace("TP-038（對應 FR-001", "TP-038（對應 FR-999"),
  (body: string) => body.replace("TP-038（對應 FR-001、FR-002", "TP-038（對應 FR-001、、FR-002"),
  (body: string) => body.replace(/### TP-038[\s\S]*$/, ""),
  (body: string) => body.replace("### FR-027", "### FR-026"),
  (body: string) => body.replace(/- 條件：[^\n]*/, ""),
 ])("rejects incomplete or altered FRD structure %#", change => {
  expect(() => parseFrContract(issue.body, { ...frd, body: change(frd.body) })).toThrow();
 });
});

describe("FR/TP coverage and closure fail closed", () => {
 it("rejects absent/unreadable FRD source", () => expect(lintAcceptanceCoverage(issue, draft, pendingLedger()).findings.join()).toContain("readable reviewed FRD"));
 it.each(["sha256", "tabId", "revisionId", "nativeBodySha256", "normalizedTextSha256"] as const)("rejects changed FRD %s", key => {
  const value = pendingLedger(); value.frd[key] = key.includes("Sha256") || key === "sha256" ? "0".repeat(64) : "different";
  expect(lintAcceptanceCoverage(source, draft, value).findings.length).toBeGreaterThan(0);
 });
 it("does not accept arbitrary normalized digest metadata", () => {
  const changed = { ...frd, normalizedTextSha256: "0".repeat(64) };
  const value = pendingLedger(); value.frd.normalizedTextSha256 = changed.normalizedTextSha256;
  expect(lintAcceptanceCoverage({ ...issue, frd: changed }, draft, value).findings.join()).toContain("normalized text digest");
 });
 it("rejects missing and duplicated FR dispositions", () => {
  const value = pendingLedger(); value.dispositions[0] = value.dispositions[1];
  expect(lintAcceptanceCoverage(source, draft, value).findings).toEqual(expect.arrayContaining(["duplicate disposition FR-002", "missing disposition FR-001"]));
 });
 it.each(tps.map(tp => tp.testPointId))("requires explicit disposition for original %s", id => {
  const value = pendingLedger(); value.testPoints = value.testPoints.filter(tp => tp.testPointId !== id);
  expect(lintAcceptanceCoverage(source, draft, value).findings).toContain(`missing test point disposition ${id}`);
 });
 it("rejects substituted TP mappings even when all IDs exist", () => {
  const value = pendingLedger(); value.testPoints[0].requirementIds = ["FR-002"];
  expect(lintAcceptanceCoverage(source, draft, value).findings).toContain("TP-001 mapping differs from original FRD");
 });
 it("never closes an unattested local partial snapshot", () => {
  const value = { ...completePlan(), plan: { ...pendingLedger(), scope: "partial" } };
  expect(lintAcceptanceClosure(source, draft, value.plan, pmReport(), { id: 100, body: draft }, { reportId: 200, specId: 100 })).toEqual(expect.arrayContaining(["partial or incomplete coverage cannot close the issue", "FR/TP closure rejects an unattested or changed local FRD snapshot"]));
 });
 it("accepts a full plan only with independently fetched authorized source/engineering evidence", () => {
  const value = completePlan();
  expect(lintAcceptanceCoverage(source, value.body, value.plan, value.evidence)).toEqual({ findings: [], fullCoverage: true, required: frs });
  expect(close(value)).toEqual([]);
 });
 it("does not promote pending FR or TP in full scope", () => {
  const value = pendingLedger(); value.scope = "full";
  expect(lintAcceptanceCoverage(source, draft, value).findings).toEqual(expect.arrayContaining(["FR-001 remains pending; cannot hand off as full issue", "TP-038 remains pending; cannot hand off as full issue"]));
 });
 it("does not close without every original TP PASS row", () => {
  for (const tp of tps.filter(tp => !["TP-028", "TP-029"].includes(tp.testPointId))) {
   const report = pmReport(); report.body = report.body.replace(`| ${tp.testPointId} | PASS |`, "");
   expect(close(completePlan(), report)).toContain(`${tp.testPointId} has no complete PM PASS rows`);
  }
 });
 it("requires exact FR/TP report columns and IDs, not incidental prose", () => {
  expect(passedOriginalRows("| FR ID | 結果 |\n|---|---|\n| note FR-001 | PASS |", "FR-001", "FR")).toBe(false);
  expect(passedOriginalRows("| notes | 結果 |\n|---|---|\n| FR-001 | PASS |", "FR-001", "FR")).toBe(false);
 });
 it.each(["read", "triage"])("refuses source attestation by %s permission", permission => {
  const value = completePlan(); value.evidence[300].permission = permission;
  expect(close(value).join()).toContain("source attestation");
 });
 it("refuses another issue, duplicate marker, and caller-unfetched attestation", () => {
  for (const body of [sourceEvidence().body + sourceEvidence().body, "https://example.com/report", "<!-- daodao:frd-source verified=true -->"]) {
   const value = completePlan(); value.evidence[300].body = body; expect(close(value).length).toBeGreaterThan(0);
  }
  const value = completePlan(); value.evidence[300].issue_url = apiIssue + "0"; expect(close(value).length).toBeGreaterThan(0);
  const noFetched = completePlan(); delete (noFetched.evidence as Partial<typeof noFetched.evidence>)[300]; expect(close(noFetched).length).toBeGreaterThan(0);
 });
 it("cannot use old source/engineering evidence after changing only the external FRD body", () => {
  const changed = { ...frd, body: frd.body.replace("FR-001 Requirement fixture", "FR-001 Changed requirement fixture") };
  changed.normalizedTextSha256 = acceptanceDigest(normalizedFrdText(changed.body));
  const value = completePlan(); value.plan.frd.sha256 = acceptanceDigest(changed.body); value.plan.frd.normalizedTextSha256 = changed.normalizedTextSha256;
  expect(lintAcceptanceCoverage({ ...issue, frd: changed }, value.body, value.plan, value.evidence).findings.join()).toContain("original issue and FRD");
 });
 it("cannot downgrade a mixed PM requirement or TP033 based on technical wording", () => {
  const value = pendingLedger(); const mixed = { requirementId: "FR-017", kind: "engineering-only", commentId: 400 };
  const tp = { testPointId: "TP-033", requirementIds: ["FR-017"], kind: "engineering-only", commentId: 400 };
  const result = lintAcceptanceCoverage(source, draft, { ...value, dispositions: value.dispositions.map(row => row.requirementId === "FR-017" ? mixed : row), testPoints: value.testPoints.map(row => row.testPointId === "TP-033" ? tp : row) }, { 400: engineerEvidence() });
  expect(result.findings).toEqual(expect.arrayContaining(["FR-017 is not explicitly engineering-only in original source", "TP-033 is not wholly source-classified engineering-only"]));
 });
 it("rejects a TP engineer-only downgrade when one mapped FR is a PM requirement", () => {
  const changed = { ...frd, body: frd.body.replace("TP-028（對應 FR-024）", "TP-028（對應 FR-024、FR-017）") };
  changed.normalizedTextSha256 = acceptanceDigest(normalizedFrdText(changed.body));
  const value = completePlan(); value.plan.frd.sha256 = acceptanceDigest(changed.body); value.plan.frd.normalizedTextSha256 = changed.normalizedTextSha256; value.plan.testPoints.find(tp => tp.testPointId === "TP-028")!.requirementIds.push("FR-017");
  expect(lintAcceptanceCoverage({ ...issue, frd: changed }, value.body, value.plan, value.evidence).findings).toContain("TP-028 is not wholly source-classified engineering-only");
 });
 it("keeps author/latest report/spec/current draft guards for FR/TP", () => {
  expect(close(completePlan(), { ...pmReport(), user: { login: "vincentxuu" } })).toContain("closure requires the actual PM report author");
  expect(close(completePlan(), pmReport(), { reportId: 201, specId: 100 })).toContain("a newer acceptance report supersedes this result");
  expect(close(completePlan(), pmReport(), { reportId: 200, specId: 101 })).toContain("a newer acceptance request supersedes this spec");
 });
 it("cannot replace TP conditions with a different numbered line or omit its FR mapping", () => {
  const value = completePlan(); const row = value.plan.testPoints.find(tp => tp.kind === "pm-steps")!;
  if (!("steps" in row)) throw new Error("fixture"); row.steps[0].sha256 = "0".repeat(64);
  expect(lintAcceptanceCoverage(source, value.body, value.plan, value.evidence).findings.join()).toContain("missing or changed");
 });
});

describe("independent review counterexamples", () => {
 it("does not accept a declared range ending in an identifier fragment", () => {
  expect(() => parseFrContract(issue.body.replace("FR-001～FR-027", "FR-001～FR-0270"), frd)).toThrow();
 });
 it.each(["FR", "TP"] as const)("rejects contradictory duplicate %s report columns", prefix => {
  expect(passedOriginalRows(`| ${prefix} ID | 結果 | 結果 |\n|---|---|---|\n| ${prefix}-001 | PASS | FAIL |`, `${prefix}-001`, prefix)).toBe(false);
  expect(passedOriginalRows(`| ${prefix} ID | ${prefix} ID | 結果 |\n|---|---|---|\n| ${prefix}-001 | ${prefix}-999 | PASS |`, `${prefix}-001`, prefix)).toBe(false);
 });
 it.each([
  (marker: string) => `\`\`\`md\n${marker}\n\`\`\``,
  (marker: string) => `\`${marker}\``,
  (marker: string) => `> ${marker}`,
  (marker: string) => `    ${marker}`,
  (marker: string) => `An example:\n${marker}`,
 ])("rejects an example instead of an explicit first-line source attestation %#", wrap => {
  const value = completePlan(); value.evidence[300].body = wrap(value.evidence[300].body);
  expect(close(value).join()).toContain("source attestation");
 });
 it("rejects an engineering example marker, without changing v1 marker rules", () => {
  const value = completePlan(); value.evidence[400].body = `\`\`\`md\n${value.evidence[400].body}\n\`\`\``;
  expect(close(value).join()).toContain("original issue and FRD");
 });
});

describe("v2 PM protocol records are actual opt-ins, not examples", () => {
 it("rejects a fenced PM PASS marker even with actual PM author and complete outside PASS tables", () => {
  const report = pmReport(); report.body = report.body.replace("<!-- daodao:acceptance-report spec=100 result=PASS -->", "```md\n<!-- daodao:acceptance-report spec=100 result=PASS -->\n```");
  expect(close(completePlan(), report).join()).toContain("first-line");
 });
 it("rejects an example request marker even when all plan/source/report evidence is otherwise complete", () => {
  const value = completePlan(); value.body = value.body.replace("<!-- daodao:acceptance-request -->", "```md\n<!-- daodao:acceptance-request -->\n```"); value.plan.draft_sha256 = acceptanceDigest(value.body);
  expect(close(value).join()).toContain("first-line");
 });
});

function runFrCli(deny?: "spec-owner" | "tp-engineer", omitSource = false) {
 const dir = mkdtempSync(join(tmpdir(), "fr-tp-cli-"));
 try {
  const value = completePlan();
  value.body = value.body.replace("<!-- daodao:acceptance-request -->", "<!-- daodao:acceptance-request -->\n## 🙋 請驗收：完整原契約\n@peggy1213-create") + "\n## 工程證據（已驗，PM 不需重做）\nnone\n## 驗完收尾\nnone\n";
  value.plan.draft_sha256 = acceptanceDigest(value.body);
  for (const tp of value.plan.testPoints) if ("commentId" in tp) tp.commentId = 401;
  const report = pmReport();
  const files = { draft: join(dir, "draft.md"), coverage: join(dir, "coverage.json"), source: join(dir, "frd.json"), calls: join(dir, "calls.jsonl") };
  writeFileSync(files.draft, value.body); writeFileSync(files.coverage, JSON.stringify(value.plan)); writeFileSync(files.source, JSON.stringify(frd));
  const script = `#!/usr/bin/env node
const fs=require('node:fs');const a=process.argv.slice(2);fs.appendFileSync(${JSON.stringify(files.calls)},JSON.stringify(a)+'\\n');
const source=${JSON.stringify(issue)}, report=${JSON.stringify(report)}, draft=${JSON.stringify(value.body)};
const comments={300:{...${JSON.stringify(sourceEvidence())},user:{login:'spec-owner'}},400:{...${JSON.stringify(engineerEvidence())},user:{login:'fr-engineer'}},401:{...${JSON.stringify(engineerEvidence())},user:{login:'tp-engineer'}}};
if(a[0]==='issue') console.log(JSON.stringify(source));
else if(a[1].includes('/collaborators/')) {const login=a[1].split('/').at(-2);console.log(JSON.stringify({permission:login===${JSON.stringify(deny)}?'read':'write'}));}
else if(a[1].includes('?per_page=')) console.log(JSON.stringify([[{id:100,created_at:'2026-12-05T00:00:00Z',body:draft},{id:200,created_at:'2026-12-05T00:01:00Z',user:{login:'peggy1213-create'},body:report.body}]]));
else if(a[1].endsWith('/200')) console.log(JSON.stringify(report));
else if(a[1].endsWith('/100')) console.log(JSON.stringify({id:100,body:draft}));
else {const id=Number(a[1].split('/').at(-1));if(!comments[id])process.exit(2);console.log(JSON.stringify(comments[id]));}
`;
  writeFileSync(join(dir, "gh"), script, { mode: 0o755 });
  const result = spawnSync(process.execPath, ["--import", "tsx", resolve("bin/pipeline/acceptance-lint.ts"), files.draft, "--issue", "576", "--coverage", files.coverage, "--report-comment", "200", "--no-locale", ...(!omitSource ? ["--frd-source", files.source] : [])], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  const calls = readFileSync(files.calls, "utf8").trim().split("\n").map(line => JSON.parse(line) as string[]);
  return { ...result, calls };
 } finally { rmSync(dir, { recursive: true, force: true }); }
}
describe("v2 CLI fetch and permission boundary (task-local fake gh, not product authentication)", () => {
 it("actually fetches source attestation and distinct TP engineering comment/author permission", () => {
  const result = runFrCli();
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("full original FR/TP PM PASS covered with authorized source attestation; closure-ready");
  for (const id of [300, 400, 401]) expect(result.calls.some(call => call[1]?.endsWith(`/comments/${id}`))).toBe(true);
  for (const writer of ["spec-owner", "fr-engineer", "tp-engineer"]) expect(result.calls.some(call => call[1]?.endsWith(`/collaborators/${writer}/permission`))).toBe(true);
 });
 it.each(["spec-owner", "tp-engineer"] as const)("denies fetched %s without write permission", writer => {
  const result = runFrCli(writer); expect(result.status).toBe(1); expect(result.stdout).not.toContain("closure-ready");
  expect(result.stderr).toContain(writer === "spec-owner" ? "source attestation" : "TP-028 needs fetched engineer PASS");
 });
 it("cannot silently omit the external source file at the CLI boundary", () => {
  const result = runFrCli(undefined, true); expect(result.status).toBe(1); expect(result.stderr).toContain("readable reviewed FRD");
 });
});

describe("round2 report continuation and formal request regressions", () => {
 it.each(["FR", "TP"] as const)("rejects mixed outer-pipe %s rows instead of ignoring contradictory FAIL", prefix => {
  const report = `| ${prefix} ID | 結果 |\n|---|---|\n| ${prefix}-001 | PASS |\n${prefix}-001 | FAIL |`;
  expect(passedOriginalRows(report, `${prefix}-001`, prefix)).toBe(false);
 });
 it.each(["FR", "TP"] as const)("rejects standalone no-outer-pipe %s result tables after a PASS table", prefix => {
  const report = `| ${prefix} ID | 結果 |\n|---|---|\n| ${prefix}-001 | PASS |\n\n${prefix} ID | 結果\n---|---\n${prefix}-001 | FAIL`;
  expect(passedOriginalRows(report, `${prefix}-001`, prefix)).toBe(false);
 });
 it.each(["partial", "full"])("rejects a marked %s handoff before closure when the request is only a fenced example", scope => {
  const value = pendingLedger(); value.scope = scope;
  const body = draft.replace("<!-- daodao:acceptance-request -->", "```md\n<!-- daodao:acceptance-request -->\n```"); value.draft_sha256 = acceptanceDigest(body);
  expect(lintAcceptanceCoverage(source, body, value).findings.join()).toContain("first-line request marker");
 });
 it("preserves an unmarked partial source inventory, explicitly not full coverage", () => {
  const value = pendingLedger(), body = "Early local source inventory, not a request for PM acceptance.";
  value.draft_sha256 = acceptanceDigest(body);
  expect(lintAcceptanceCoverage(source, body, value)).toEqual({ findings: [], fullCoverage: false, required: frs });
 });
 it.each(["條件：", "操作：", "預期結果："])("rejects an empty normative TP %s value", label => {
  const changed = frd.body.replace(new RegExp(`- ${label}[^\\n]*`), `- ${label}   `);
  expect(() => parseFrContract(issue.body, { ...frd, body: changed })).toThrow();
 });
});

function withoutEngineerPmRows(body: string): string {
 const omitted = new Set(["FR-024", "FR-025", "TP-028", "TP-029"].map(id => `| ${id} | PASS |`));
 return body.split("\n").filter(line => !omitted.has(line)).join("\n");
}
describe("v2 engineering evidence cannot override a contradictory latest PM report", () => {
 it("allows genuinely absent PM rows for source-classified engineer-only requirements and TPs", () => {
  const report = pmReport();
  report.body = withoutEngineerPmRows(report.body);
  for (const id of ["FR-024", "FR-025", "TP-028", "TP-029"]) expect(report.body).not.toContain(`| ${id} | PASS |`);
  expect(close(completePlan(), report)).toEqual([]);
 });
 it.each(["FR-024", "FR-025", "TP-028", "TP-029"])("rejects explicit failure/invalid PM rows for %s despite older valid engineering PASS", id => {
  for (const result of ["FAIL", "BLOCKED", "", "UNKNOWN"]) {
   const report = pmReport(); report.body = report.body.replace(`| ${id} | PASS |`, `| ${id} | ${result} |`);
   expect(close(completePlan(), report).join()).toContain(`${id} has contradictory PM report rows`);
  }
 });
 it.each(["FR", "TP"] as const)("does not confuse an explicit malformed %s result table with absent optional PM rows", prefix => {
  const report = pmReport();
  report.body = withoutEngineerPmRows(report.body);
  for (const id of ["FR-024", "FR-025", "TP-028", "TP-029"]) expect(report.body).not.toContain(`| ${id} | PASS |`);
  const id = prefix === "FR" ? "FR-024" : "TP-028";
  report.body += `\n\n| ${prefix} ID | 結果 |\n| malformed | delimiter |\n| ${id} | FAIL |\n`;
  expect(close(completePlan(), report).join()).toContain(`${id} has contradictory PM report rows`);
 });
});

describe("round4 exact identifier tables cannot hide results behind an unsupported column", () => {
 it.each(["FR", "TP"] as const)("treats an exact %s ID table without 結果 as invalid, not optional absence", prefix => {
  const id = prefix === "FR" ? "FR-024" : "TP-028";
  expect(passedOriginalRows(`| ${prefix} ID | Result |\n|---|---|\n| ${id} | FAIL |`, id, prefix, true)).toBe(false);
 });
 it.each(["FR", "TP"] as const)("rejects a second malformed %s result header even after valid PASS rows", prefix => {
  const report = pmReport(), id = prefix === "FR" ? "FR-024" : "TP-028";
  report.body += `\n\n| ${prefix} ID | Result |\n|---|---|\n| ${id} | FAIL |\n`;
  expect(close(completePlan(), report).join()).toContain(`${id} has contradictory PM report rows`);
 });
});

describe("round5 non-result table block boundaries", () => {
 it("ignores identifier words in unrelated table data rather than treating them as a new result header", () => {
  const report = pmReport();
  report.body += "\n\n| 欄位 | 說明 |\n|---|---|\n| FR ID | 識別字範例 |\n| TP ID | 另一個範例 |\n";
  expect(close(completePlan(), report)).toEqual([]);
 });
 it("still rejects an actual contradictory result table after an unrelated table ends", () => {
  const report = pmReport();
  report.body += "\n\n| 欄位 | 說明 |\n|---|---|\n| FR ID | 識別字範例 |\n\n| TP ID | Result |\n|---|---|\n| TP-028 | FAIL |\n";
  expect(close(completePlan(), report).join()).toContain("TP-028 has contradictory PM report rows");
 });
});


it("still rejects malformed continuation inside an existing result table without inventing a new table header", () => {
 const report = pmReport();
 report.body += "\n| FR ID | 結果 |\n| malformed | delimiter |\n| FR-024 | FAIL |\n";
 expect(close(completePlan(), report).length).toBeGreaterThan(0);
});

describe("round6 unrelated table consumption ends at non-row blocks", () => {
 it.each(["## 測試 | 結果", "這是普通段落 | 分隔文字", "> 引述 | 說明"])("does not swallow a following contradictory result table after %s", boundary => {
  const report = pmReport();
  report.body += `\n\n| 欄位 | 說明 |\n|---|---|\n| FR ID | 識別字範例 |\n${boundary}\n| TP ID | 結果 |\n|---|---|\n| TP-028 | FAIL |\n`;
  expect(close(completePlan(), report)).toContain("TP-028 has contradictory PM report rows");
 });
});

describe("carrying an earlier PM PASS for FR/TP sources", () => {
 // 選一條 PM 驗收的 FR，且對應它的 TP 都只對應這一條，沿用時不會牽動其他 FR。
 const carriedFr = frs.find(fr => !["FR-024", "FR-025"].includes(fr) && tps.some(tp => tp.requirementIds.includes(fr)) && tps.filter(tp => tp.requirementIds.includes(fr)).every(tp => tp.requirementIds.length === 1))!;
 const carriedTps = tps.filter(tp => tp.requirementIds.includes(carriedFr)).map(tp => tp.testPointId);
 const table = (ids: string[], prefix: "FR" | "TP") => `| ${prefix} ID | 結果 |\n|---|---|\n${ids.map(id => `| ${id} | PASS |`).join("\n")}`;
 const priorReport = (id = 350) => ({ id, user: { login: "peggy1213-create" }, issue_url: apiIssue, created_at: "2026-12-01T10:00:00Z", body: `<!-- daodao:acceptance-report spec=90 result=BLOCKED -->\n${table([carriedFr], "FR")}\n\n${table(carriedTps, "TP")}` });
 const recheckEvidence = () => ({ issue_url: apiIssue, permission: "write", created_at: "2026-12-02T10:00:00Z", body: `<!-- daodao:engineering-evidence source_sha256=${acceptanceDigest(issue.body)} frd_binding_sha256=${binding()} -->\n${table([carriedFr], "FR")}\n\n${table(carriedTps, "TP")}` });
 function carryPlan(reportId = 350) {
  const base = completePlan();
  const body = `${base.body}- 沿用先前 PM 驗收（這輪不用重驗）：${[carriedFr, ...carriedTps].join("、")}\n`;
  const entry = { kind: "prior-pm-pass", reportId, unaffected: "這輪只補 dev 測試資料，沒有合併任何程式改動", recheckCommentId: 450 };
  const plan = {
   ...base.plan, draft_sha256: acceptanceDigest(body),
   dispositions: base.plan.dispositions.map((item: { requirementId: string }) => item.requirementId === carriedFr ? { requirementId: carriedFr, ...entry } : item),
   testPoints: base.plan.testPoints.map((item: { testPointId: string; requirementIds: string[] }) => carriedTps.includes(item.testPointId) ? { testPointId: item.testPointId, requirementIds: item.requirementIds, ...entry } : item),
  };
  return { body, plan, evidence: { ...base.evidence, 450: recheckEvidence() } };
 }
 const context = (reports = [priorReport()]) => ({ reports, mergedPrs: [] });
 const lint = (value = carryPlan(), reports = [priorReport()]) => lintAcceptanceCoverage(source, value.body, value.plan, value.evidence, context(reports));

 it("covers the full contract when one PM requirement and its test points carry an earlier PASS", () => {
  expect(carriedTps.length).toBeGreaterThan(0);
  expect(lint()).toMatchObject({ findings: [], fullCoverage: true });
 });
 it("rejects a carry when the source attestation was posted after the PM report, so the PM may have tested another contract", () => {
  // 來源確認留言是 300；報告 250 早於它。
  const findings = lint(carryPlan(250), [priorReport(250)]).findings.join("\n");
  expect(findings).toContain(`${carriedFr} prior PASS needs a source attestation of the current issue and FRD posted before that report`);
 });
 it("rejects a carry when the prior report has no PASS row for one of the carried test points", () => {
  const report = priorReport(); report.body = report.body.replace(`| ${carriedTps[0]} | PASS |`, `| ${carriedTps[0]} | BLOCKED |`);
  expect(lint(carryPlan(), [report]).findings).toEqual([`${carriedTps[0]} has no complete PASS rows in prior PM report 350`]);
 });
 it("closes when the latest PM report passes everything else and omits the carried rows, but not when it contradicts them", () => {
  const value = carryPlan(), latest = pmReport();
  const omitted = { ...latest, id: 500, created_at: "2026-12-03T10:00:00Z", body: latest.body.split("\n").filter((line: string) => ![carriedFr, ...carriedTps].some(id => line.startsWith(`| ${id} |`))).join("\n") };
  expect(omitted.body).not.toBe(latest.body);
  const close2 = (report: typeof omitted) => lintAcceptanceClosure(source, value.body, value.plan, report, { id: 100, body: value.body }, { reportId: report.id, specId: 100 }, value.evidence, context([priorReport(), report]));
  expect(close2(omitted)).toEqual([]);
  const contradicted = { ...omitted, body: `${omitted.body}\n\n| TP ID | 結果 |\n|---|---|\n| ${carriedTps[0]} | FAIL |` };
  expect(close2(contradicted).join("\n")).toContain(`${carriedTps[0]} has contradictory PM report rows`);
 });
});


describe("repair handoff atomic-result counterexamples", () => {
 it("does not let 14a login-return PASS clear 14b reflection-prompt FAIL under the same FR and TP", () => {
  const report = pmReport();
  report.body += "\n## Re-test details\n| FR ID | TP ID note | branch | 結果 |\n|---|---|---|---|\n| FR-002 | TP-002 | 14a Google login returns to reflection | PASS |\n| FR-002 | TP-002 | 14b show the required reflection-specific login prompt | FAIL |\n\n| TP ID | branch | 結果 |\n|---|---|---|\n| TP-002 | 14a Google login returns to reflection | PASS |\n| TP-002 | 14b show the required reflection-specific login prompt | FAIL |\n";
  const allPass = report.body.replaceAll("| FAIL |", "| PASS |");
  expect(passedOriginalRows(allPass, "FR-002", "FR")).toBe(true);
  expect(passedOriginalRows(allPass, "TP-002", "TP")).toBe(true);
  const findings = close(completePlan(), report).join("\n");
  expect(findings).toContain("FR-002");
  expect(findings).toContain("TP-002");
  expect(passedOriginalRows(report.body, "FR-002", "FR")).toBe(false);
  expect(passedOriginalRows(report.body, "TP-002", "TP")).toBe(false);
 });
 it("rejects replacing an unchanged seventeen-step coverage mapping with a six-step summary", () => {
  const value = completePlan();
  const pmTps = tps.filter(tp => !["TP-028", "TP-029"].includes(tp.testPointId));
  const groups = Array.from({ length: 17 }, () => [] as typeof pmTps);
  pmTps.forEach((tp, index) => groups[index % groups.length].push(tp));
  const lines = groups.map((group, index) => `${index + 1}. 原步驟條件與預期（${[...new Set(group.flatMap(tp => tp.requirementIds))].join("、")}；${group.map(tp => tp.testPointId).join("、")}）。`);
  value.body = `<!-- daodao:acceptance-request -->\n## 驗收步驟\n${lines.join("\n")}\n`;
  value.plan.draft_sha256 = acceptanceDigest(value.body);
  for (const row of value.plan.dispositions) if ("steps" in row) row.steps = lines.flatMap((line, index) => line.includes(row.requirementId) ? [{ number: index + 1, sha256: acceptanceDigest(line) }] : []);
  for (const row of value.plan.testPoints) if ("steps" in row) row.steps = lines.flatMap((line, index) => line.includes(row.testPointId) ? [{ number: index + 1, sha256: acceptanceDigest(line) }] : []);
  expect(lintAcceptanceCoverage(source, value.body, value.plan, value.evidence).fullCoverage).toBe(true);
  const shortened = `<!-- daodao:acceptance-request -->\n## 驗收步驟\n${lines.slice(0, 6).join("\n")}\n`;
  value.plan.draft_sha256 = acceptanceDigest(shortened);
  const result = lintAcceptanceCoverage(source, shortened, value.plan, value.evidence);
  expect(result.fullCoverage).toBe(false);
  expect(result.findings.length).toBeGreaterThan(0);
 });
});
