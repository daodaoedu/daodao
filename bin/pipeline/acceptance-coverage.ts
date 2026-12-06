/** Original Required AC coverage, separate from wording and evidence truth. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { frCoverageSchema, frdAttestationValid, hasExactV2Record, lintFrCoverage } from "./acceptance-fr-coverage.js";
import { passedOriginalRows } from "./acceptance-fr-contract.js";
import type { ReviewedFrdSnapshot } from "./acceptance-fr-contract.js";

export const acceptanceDigest = (text: string): string => createHash("sha256").update(text).digest("hex");
const digest = z.string().regex(/^[a-f0-9]{64}$/);
// Self-contained Required tables retain their original AC or TP identifiers; formal FR/TP sources use v2.
const tableRequirementId = /^(?:AC|TP)-\d+$/;
const pmStep = z.object({ number: z.number().int().positive(), sha256: digest }).strict();
const disposition = z.discriminatedUnion("kind", [
  z.object({ ac: z.string().regex(tableRequirementId), kind: z.literal("pm-steps"), steps: z.array(pmStep).min(1) }).strict(),
  z.object({ ac: z.string().regex(tableRequirementId), kind: z.literal("pending"), reason: z.string().trim().min(1) }).strict(),
  z.object({ ac: z.string().regex(tableRequirementId), kind: z.literal("engineering-only"), commentId: z.number().int().positive() }).strict(),
  // 沿用先前 PM PASS 必須逐條明寫：哪一份報告、為什麼之後的改動沒影響、工程在哪則留言重跑過。
  z.object({
    ac: z.string().regex(tableRequirementId), kind: z.literal("prior-pm-pass"),
    reportId: z.number().int().positive(), unaffected: z.string().trim().min(10), recheckCommentId: z.number().int().positive(),
  }).strict(),
]);
export const acceptanceCoverageV1Schema = z.object({
  schemaVersion: z.literal(1),
  issue: z.string().regex(/^https:\/\/github\.com\/daodaoedu\/daodao\/issues\/[1-9]\d*$/),
  source_sha256: digest,
  draft_sha256: digest,
  scope: z.enum(["full", "partial"]),
  dispositions: z.array(disposition).min(1),
}).strict();
export const acceptanceCoverageSchema = z.union([acceptanceCoverageV1Schema, frCoverageSchema]);
export type AcceptanceCoverage = z.infer<typeof acceptanceCoverageSchema>;
export type CoverageSource = { url: string; body: string; frd?: ReviewedFrdSnapshot };
export type EngineeringEvidence = { body: string; issue_url: string; permission: string };
export type CoverageResult = { findings: string[]; fullCoverage: boolean; required: string[] };
export type PmReport = { id: number; body: string; user?: { login?: string }; issue_url?: string };
export const PM_LOGIN = "peggy1213-create";
const reportMarker = /<!--\s*daodao:acceptance-report spec=(\d+) result=(PASS|FAIL|BLOCKED)\s*-->/g;

/** Examples/comments are data, not normative tables, PM steps or observed results. */
function markdownLines(body: string): string[] {
  const lines = body.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, text => text.replace(/[^\n]/g, " ")).split("\n");
  let fence: { char: string; length: number } | undefined;
  return lines.map(line => {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (match && !fence) { fence = { char: match[1][0], length: match[1].length }; return ""; }
    if (fence) {
      if (match && match[1][0] === fence.char && match[1].length >= fence.length && line.trim() === match[1]) fence = undefined;
      return "";
    }
    return line;
  });
}

/** Fail closed on missing/multiple contracts rather than guessing which prose is normative. */
export function requiredAcceptanceIds(body: string): string[] {
  const lines = markdownLines(body);
  if (lines.some(line => /^\|\s*FR ID\s*\|/.test(line))) throw new Error("formal FR/TP sources require the v2 source contract");
  const headers = lines.flatMap((line, index) => /^\|\s*AC ID\s*\|\s*Required\s*\|/i.test(line) ? [index] : []);
  if (headers.length !== 1) throw new Error("original issue needs exactly one AC ID / Required table");
  const headerCells = lines[headers[0]].split("|").slice(1, -1);
  const delimiterCells = (lines[headers[0] + 1] ?? "").split("|").slice(1, -1);
  if (delimiterCells.length !== headerCells.length || !delimiterCells.every(cell => /^\s*:?-{3,}:?\s*$/.test(cell))) throw new Error("original AC table needs a valid delimiter row");
  const ids: string[] = [];
  for (let i = headers[0] + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) {
      if (lines[i].includes("|")) throw new Error("original AC table has unsupported continuation; retain leading pipes");
      break;
    }
    const cells = lines[i].split("|").map(cell => cell.trim());
    if (cells.length !== headerCells.length + 2) throw new Error("original AC row differs from header shape");
    if (!tableRequirementId.test(cells[1] ?? "")) throw new Error("unrecognized AC identifier in original contract");
    if (/^yes$/i.test(cells[2])) ids.push(cells[1]);
    else if (!/^no$/i.test(cells[2])) throw new Error(`unrecognized Required value for ${cells[1]}`);
  }
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error("original contract needs unique Required ACs");
  return ids;
}

/** Only an explicit source classification is authoritative; prose mentions/API subbranches are not. */
function isEngineeringOnly(body: string, ac: string): boolean {
  const lines = markdownLines(body);
  const index = lines.findIndex(line => /^\|\s*AC ID\s*\|\s*Required\s*\|/i.test(line));
  if (index < 0) return false;
  const columns = lines[index].split("|").map(cell => cell.trim());
  const column = columns.indexOf("驗收方式");
  const givenColumn = columns.indexOf("Given／When／Then");
  for (let i = index + 2; i < lines.length && lines[i].trim().startsWith("|"); i++) {
    const row = lines[i].split("|").map(cell => cell.trim());
    if (row[1] === ac) {
      if (column >= 0) return row[column] === "僅工程驗收";
      return givenColumn >= 0 && /（工程驗收項）$/.test(row[givenColumn] ?? "");
    }
  }
  return false;
}

/** undefined = a table shape we cannot read safely; [] = the AC has no result row. */
function acResults(body: string, ac: string): string[] | undefined {
  const lines = markdownLines(body);
  const results: string[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const text = lines[i].trim();
    const candidate = text.replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
    // Unsupported Markdown tables must not hide a FAIL behind canonical PASS rows.
    if (!/^\|.*\|$/.test(text)) {
      if (candidate.includes("結果") && candidate.some(cell => /\b(?:AC|TP)\b/.test(cell))) return undefined;
      continue;
    }
    const cells = (line: string) => line.trim().split("|").slice(1, -1).map(cell => cell.trim());
    const header = cells(lines[i]);
    const resultColumns = header.flatMap((cell, index) => cell === "結果" ? [index] : []);
    if (resultColumns.length > 1) return undefined;
    if (resultColumns.length === 0) continue;
    const resultColumn = resultColumns[0];
    const identifierColumns = header.flatMap((cell, index) => /\b(?:AC|TP)\b/.test(cell) ? [index] : []);
    if (identifierColumns.length !== 1) {
      // A second identifier column must not hide contradictory results for the same requirement.
      if (identifierColumns.length > 1) return undefined;
      continue;
    }
    const acColumn = identifierColumns[0];
    const delimiter = cells(lines[i + 1]);
    if (delimiter.length !== header.length || !delimiter.every(cell => /^:?-{3,}:?$/.test(cell))) continue;
    i += 2;
    for (; i < lines.length && lines[i].trim().startsWith("|"); i++) {
      const row = cells(lines[i]);
      if (new RegExp(`(?<![A-Za-z0-9_-])${ac}(?![A-Za-z0-9_-])`).test(row[acColumn] ?? "")) results.push(row.length === header.length ? row[resultColumn] : "invalid");
    }
    if (i < lines.length && lines[i].trim() && lines[i].includes("|")) return undefined;
    i--;
  }
  return results;
}

function passedAcRows(body: string, ac: string): boolean {
  const results = acResults(body, ac);
  return !!results && results.length > 0 && results.every(result => result === "PASS");
}

/** 報告裡至少要有一張讀得懂的逐 AC 結果表，才能判斷它涵蓋了哪些 AC。 */
function hasResultTable(body: string): boolean {
  const lines = markdownLines(body);
  const cells = (line: string) => line.trim().split("|").slice(1, -1).map(cell => cell.trim());
  return lines.some((line, index) => {
    if (!/^\|.*\|$/.test(line.trim())) return false;
    const header = cells(line);
    const delimiter = cells(lines[index + 1] ?? "");
    return header.includes("結果") && header.some(cell => /\b(?:AC|TP)\b/.test(cell))
      && delimiter.length === header.length && delimiter.every(cell => /^:?-{3,}:?$/.test(cell));
  });
}

/** 沿用的 AC 要讓 PM 在交接稿上看得到，才有機會否決。 */
function draftDeclaresCarryover(body: string, ac: string): boolean {
  const id = new RegExp(`(?<![A-Za-z0-9_-])${ac}(?![A-Za-z0-9_-])`);
  return markdownLines(body).some(line => line.includes("沿用先前 PM 驗收") && id.test(line));
}

/** Keep full numbered line bytes bound to coverage; the AC must also be visible in its PM step. */
export function acceptanceStepLines(body: string): Map<number, string> {
  const lines = markdownLines(body);
  const start = lines.findIndex(line => /^(?:#{1,6}\s+|\s*[-*]\s*)\**驗收步驟/.test(line));
  const result = new Map<number, string>();
  if (start < 0) return result;
  const heading = /^#{1,6}\s/.test(lines[start]);
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (heading ? /^(?:#{1,6}\s|[✅❌])/.test(line) : /^\S/.test(line) && !/^\d+[.)、．]/.test(line)) break;
    const m = line.match(/^\s*(\d+)[.)、．]\s*\S/);
    if (m) {
      const number = Number(m[1]);
      if (result.has(number)) throw new Error(`duplicate PM step ${number}`);
      result.set(number, line);
    }
  }
  return result;
}

export function lintAcceptanceCoverage(source: CoverageSource, body: string, value: unknown, engineeringEvidence: Record<number, EngineeringEvidence> = {}, pmReports: PmReport[] = []): CoverageResult {
  const parsed = acceptanceCoverageSchema.safeParse(value);
  if (!parsed.success) return { findings: ["coverage schema invalid: every AC needs pm-steps, explicit pending, source-classified engineering-only evidence, or an explicit prior-pm-pass with report, reason and recheck; prior PASS is not automatically accepted"], fullCoverage: false, required: [] };
  const coverage = parsed.data;
  if (coverage.schemaVersion === 2) {
    try { return lintFrCoverage(source, body, coverage, engineeringEvidence, acceptanceStepLines(body)); }
    catch (error) { return { findings: [String(error)], fullCoverage: false, required: [] }; }
  }
  const findings: string[] = [];
  if (coverage.issue !== source.url) findings.push("coverage issue differs from original issue");
  if (coverage.source_sha256 !== acceptanceDigest(source.body)) findings.push("original issue contract changed; review and regenerate coverage");
  if (coverage.draft_sha256 !== acceptanceDigest(body)) findings.push("handoff draft changed; review and regenerate coverage");
  let required: string[], steps: Map<number, string>;
  try { required = requiredAcceptanceIds(source.body); steps = acceptanceStepLines(body); }
  catch (error) { return { findings: [...findings, String(error)], fullCoverage: false, required: [] }; }
  const seen = new Set<string>();
  for (const item of coverage.dispositions) {
    if (seen.has(item.ac)) findings.push(`duplicate disposition ${item.ac}`);
    seen.add(item.ac);
    if (!required.includes(item.ac)) findings.push(`unknown or nonrequired AC ${item.ac}`);
    if (item.kind === "pending") {
      if (coverage.scope === "full") findings.push(`${item.ac} remains pending; cannot hand off as full issue`);
      continue;
    }
    if (item.kind === "engineering-only") {
      if (!isEngineeringOnly(source.body, item.ac)) findings.push(`${item.ac} is not explicitly engineering-only in original source`);
      const evidence = engineeringEvidence[item.commentId];
      const issueApi = source.url.replace("https://github.com/", "https://api.github.com/repos/");
      if (!evidence || evidence.issue_url !== issueApi || !["write", "maintain", "admin"].includes(evidence.permission)
        || !evidence.body.includes(`<!-- daodao:engineering-evidence source_sha256=${acceptanceDigest(source.body)} -->`)
        || !passedAcRows(evidence.body, item.ac)) findings.push(`${item.ac} needs fetched engineer PASS evidence bound to original source`);
      continue;
    }
    if (item.kind === "prior-pm-pass") {
      const issueApi = source.url.replace("https://github.com/", "https://api.github.com/repos/");
      const prior = pmReports.find(report => report.id === item.reportId);
      if (!prior || prior.user?.login !== PM_LOGIN || prior.issue_url !== issueApi || [...prior.body.matchAll(reportMarker)].length !== 1) {
        findings.push(`${item.ac} prior PASS needs a fetched PM report on this issue`);
        continue;
      }
      if (!passedAcRows(prior.body, item.ac)) findings.push(`${item.ac} has no complete PASS rows in prior PM report ${item.reportId}`);
      for (const later of pmReports) {
        if (later.id <= item.reportId || later.user?.login !== PM_LOGIN || later.issue_url !== issueApi) continue;
        const results = acResults(later.body, item.ac);
        // 沒有結果表的報告（只用文字描述）看不出推翻了哪幾條，一律當作推翻。
        if (!hasResultTable(later.body) || !results || results.some(result => result !== "PASS")) findings.push(`${item.ac} prior PASS is superseded by a later non-PASS row in PM report ${later.id}`);
      }
      const recheck = engineeringEvidence[item.recheckCommentId];
      if (item.recheckCommentId <= item.reportId || !recheck || recheck.issue_url !== issueApi || !["write", "maintain", "admin"].includes(recheck.permission)
        || !recheck.body.includes(`<!-- daodao:engineering-evidence source_sha256=${acceptanceDigest(source.body)} -->`)
        || !passedAcRows(recheck.body, item.ac)) findings.push(`${item.ac} prior PASS needs an engineer recheck posted after that report and bound to original source`);
      if (!draftDeclaresCarryover(body, item.ac)) findings.push(`${item.ac} must be listed in the handoff as 沿用先前 PM 驗收 so the PM can object`);
      continue;
    }
    const usedSteps = new Set<number>();
    for (const step of item.steps) {
      if (usedSteps.has(step.number)) findings.push(`${item.ac} repeats PM step ${step.number}`);
      usedSteps.add(step.number);
      const line = steps.get(step.number);
      if (!line || acceptanceDigest(line) !== step.sha256) findings.push(`${item.ac} PM step ${step.number} missing or changed`);
      if (line && !new RegExp(`(?<![A-Za-z0-9_-])${item.ac}(?![A-Za-z0-9_-])`).test(line)) findings.push(`${item.ac} must be explicitly mapped in PM step ${step.number}`);
    }
  }
  for (const ac of required) if (!seen.has(ac)) findings.push(`missing disposition ${ac}`);
  return { findings, fullCoverage: findings.length === 0 && coverage.scope === "full", required };
}

/** A fetched report is checked against the fetched spec; a URL alone is never prior PASS evidence. */
export function lintAcceptanceClosure(
  source: CoverageSource, body: string, value: unknown,
  report: { id?: number; body: string; user?: { login?: string }; issue_url?: string },
  spec: { body: string; id?: number },
  latest: { reportId: number; specId: number },
  engineeringEvidence: Record<number, EngineeringEvidence> = {},
  pmReports: PmReport[] = [],
): string[] {
  const result = lintAcceptanceCoverage(source, body, value, engineeringEvidence, pmReports);
  const findings = [...result.findings];
  if (!result.fullCoverage) findings.push("partial or incomplete coverage cannot close the issue");
  if (latest.specId !== spec.id) findings.push("a newer acceptance request supersedes this spec");
  if (latest.reportId !== report.id) findings.push("a newer acceptance report supersedes this result");
  if (report.user?.login !== PM_LOGIN) findings.push("closure requires the actual PM report author");
  const expectedApiIssue = source.url.replace("https://github.com/", "https://api.github.com/repos/");
  if (report.issue_url !== expectedApiIssue) findings.push("PM report belongs to another issue");
  if (spec.body !== body) findings.push("PM report spec differs from the frozen handoff draft");
  const markers = [...report.body.matchAll(/<!--\s*daodao:acceptance-report spec=(\d+) result=(PASS|FAIL|BLOCKED)\s*-->/g)];
  const marker = markers.length === 1 ? markers[0] : undefined;
  if ([...spec.body.matchAll(/<!--\s*daodao:acceptance-request\s*-->/g)].length !== 1) findings.push("handoff spec must have exactly one request marker");
  if (!marker || Number(marker[1]) !== spec.id || marker[2] !== "PASS") findings.push("PM report must PASS this exact spec");
  const coverage = acceptanceCoverageSchema.safeParse(value);
  if (coverage.success && coverage.data.schemaVersion === 2) {
    const v2 = coverage.data;
    if (!hasExactV2Record(body, "acceptance-request", "<!-- daodao:acceptance-request -->")) findings.push("v2 handoff requires an exact first-line request marker");
    if (!hasExactV2Record(report.body, "acceptance-report", `<!-- daodao:acceptance-report spec=${spec.id} result=PASS -->`)) findings.push("v2 PM report requires an exact first-line PASS marker for this spec");
    if (!frdAttestationValid(source, v2, engineeringEvidence)) findings.push("FR/TP closure rejects an unattested or changed local FRD snapshot");
    for (const fr of result.required) {
      if (v2.dispositions.some(item => item.requirementId === fr && item.kind === "engineering-only")) {
        if (!passedOriginalRows(report.body, fr, "FR", true)) findings.push(`${fr} has contradictory PM report rows`);
        continue;
      }
      if (!passedOriginalRows(report.body, fr, "FR")) findings.push(`${fr} has no complete PM PASS rows`);
    }
    for (const tp of v2.testPoints) {
      if (tp.kind === "engineering-only") {
        if (!passedOriginalRows(report.body, tp.testPointId, "TP", true)) findings.push(`${tp.testPointId} has contradictory PM report rows`);
      } else if (!passedOriginalRows(report.body, tp.testPointId, "TP")) findings.push(`${tp.testPointId} has no complete PM PASS rows`);
    }
  } else {
    for (const ac of result.required) {
      const item = coverage.success && coverage.data.schemaVersion === 1 ? coverage.data.dispositions.find(entry => entry.ac === ac) : undefined;
      if (item?.kind === "engineering-only") continue;
      if (item?.kind === "prior-pm-pass") {
        // 沿用的 AC 這輪不用重驗；但 PM 這輪若對它寫了非 PASS，舊 PASS 不算數。
        const results = acResults(report.body, ac);
        if (!results || results.some(entry => entry !== "PASS")) findings.push(`${ac} carried-over PASS is contradicted by this PM report`);
        continue;
      }
      if (!passedAcRows(report.body, ac)) findings.push(`${ac} has no complete PM PASS rows`);
    }
  }
  return findings;
}
