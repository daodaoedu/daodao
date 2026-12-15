import { z } from "zod";
import { contractDigest, contractLines, frdBindingDigest, frdReferenceSchema, normalizedFrdText, originalIds, parseFrContract, passedOriginalRows, reviewedFrdSnapshotSchema, sha256Schema } from "./acceptance-fr-contract.js";
import type { ReviewedFrdSnapshot } from "./acceptance-fr-contract.js";
import type { CoverageResult, CoverageSource, EngineeringEvidence } from "./acceptance-coverage.js";
import { carryFields, draftDeclaresCarryover, lintCarry, type Carry, type CarryContext } from "./acceptance-carryover.js";

const step = z.object({ number: z.number().int().positive(), sha256: sha256Schema }).strict();
const kinds = {
  pending: { kind: z.literal("pending"), reason: z.string().trim().min(1) },
  pm: { kind: z.literal("pm-steps"), steps: z.array(step).min(1) },
  engineering: { kind: z.literal("engineering-only"), commentId: z.number().int().positive() },
  carry: carryFields,
};
const fr = { requirementId: z.string().regex(/^FR-\d{2,3}$/) };
const tp = { testPointId: z.string().regex(/^TP-\d{2,3}$/), requirementIds: z.array(z.string().regex(/^FR-\d{2,3}$/)).min(1) };
export const frCoverageSchema = z.object({
  schemaVersion: z.literal(2), contractKind: z.literal("frd-fr-tp"),
  issue: z.string().regex(/^https:\/\/github\.com\/daodaoedu\/daodao\/issues\/[1-9]\d*$/),
  source_sha256: sha256Schema, draft_sha256: sha256Schema, frd: frdReferenceSchema,
  scope: z.enum(["full", "partial"]),
  dispositions: z.discriminatedUnion("kind", [z.object({ ...fr, ...kinds.pending }).strict(), z.object({ ...fr, ...kinds.pm }).strict(), z.object({ ...fr, ...kinds.engineering }).strict(), z.object({ ...fr, ...kinds.carry }).strict()]).array().min(1),
  testPoints: z.discriminatedUnion("kind", [z.object({ ...tp, ...kinds.pending }).strict(), z.object({ ...tp, ...kinds.pm }).strict(), z.object({ ...tp, ...kinds.engineering }).strict(), z.object({ ...tp, ...kinds.carry }).strict()]).array().min(1),
}).strict();
export type FrCoverage = z.infer<typeof frCoverageSchema>;
const authorized = (source: CoverageSource, evidence?: EngineeringEvidence): evidence is EngineeringEvidence => Boolean(evidence && evidence.issue_url === source.url.replace("https://github.com/", "https://api.github.com/repos/") && ["write", "maintain", "admin"].includes(evidence.permission));
export const hasExactV2Record = (body: string, prefix: string, expected: string): boolean => {
  const markers = body.match(new RegExp(`<!--\\s*daodao:${prefix}\\b[\\s\\S]*?-->`, "g")) ?? [];
  // A first-line opt-in record is not a fenced/quoted example or incidental mention.
  return body.split(/\r?\n/)[0] === expected && markers.length === 1 && markers[0] === expected;
};
export function frdAttestationValid(source: CoverageSource, coverage: FrCoverage, evidence: Record<number, EngineeringEvidence>): boolean {
  const snapshot = reviewedFrdSnapshotSchema.safeParse(source.frd);
  if (!snapshot.success || !coverage.frd.attestationCommentId) return false;
  const comment = evidence[coverage.frd.attestationCommentId];
  return authorized(source, comment) && hasExactV2Record(comment.body, "frd-source", `<!-- daodao:frd-source source_sha256=${contractDigest(source.body)} frd_binding_sha256=${frdBindingDigest(source.body, snapshot.data)} -->`);
}
function engineerPass(source: CoverageSource, snapshot: ReviewedFrdSnapshot, commentId: number, id: string, prefix: "FR" | "TP", evidence: Record<number, EngineeringEvidence>): boolean {
  const comment = evidence[commentId];
  return authorized(source, comment) && hasExactV2Record(comment.body, "engineering-evidence", `<!-- daodao:engineering-evidence source_sha256=${contractDigest(source.body)} frd_binding_sha256=${frdBindingDigest(source.body, snapshot)} -->`) && passedOriginalRows(comment.body, id, prefix);
}
/** 報告裡有讀得懂的 FR／TP 逐項結果表，才看得出它涵蓋了哪些項目。 */
function hasFrResultTable(body: string): boolean {
  const lines = contractLines(body);
  const cells = (line: string) => line.trim().split("|").slice(1, -1).map(cell => cell.trim());
  return lines.some((line, index) => {
    if (!/^\|.*\|$/.test(line.trim())) return false;
    const header = cells(line), delimiter = cells(lines[index + 1] ?? "");
    return header.includes("結果") && (header.includes("FR ID") || header.includes("TP ID")) && delimiter.length === header.length && delimiter.every(cell => /^:?-{3,}:?$/.test(cell));
  });
}

export function lintFrCoverage(source: CoverageSource, body: string, coverage: FrCoverage, evidence: Record<number, EngineeringEvidence>, steps: Map<number, string>, carry: CarryContext = { reports: [] }): CoverageResult {
  const findings: string[] = [];
  const marked = /<!--\s*daodao:acceptance-request\b/.test(body);
  if ((coverage.scope === "full" || marked) && !hasExactV2Record(body, "acceptance-request", "<!-- daodao:acceptance-request -->")) findings.push("v2 formal handoff requires an exact first-line request marker");
  if (coverage.issue !== source.url) findings.push("coverage issue differs from original issue");
  if (coverage.source_sha256 !== contractDigest(source.body)) findings.push("original issue contract changed; review and regenerate coverage");
  if (coverage.draft_sha256 !== contractDigest(body)) findings.push("handoff draft changed; review and regenerate coverage");
  const snapshot = reviewedFrdSnapshotSchema.safeParse(source.frd);
  if (!snapshot.success) return { findings: [...findings, "v2 needs a readable reviewed FRD snapshot; missing source is not acceptance evidence"], fullCoverage: false, required: [] };
  const actual = snapshot.data;
  if (actual.normalizedTextSha256 !== contractDigest(normalizedFrdText(actual.body))) findings.push("FRD normalized text digest does not match the captured Markdown body");
  if (coverage.frd.sha256 !== contractDigest(actual.body) || ["url", "tabId", "revisionId", "nativeBodySha256", "normalizedTextSha256"].some(key => coverage.frd[key as keyof typeof coverage.frd] !== actual[key as keyof typeof actual])) findings.push("FRD source identity or bytes changed; review and regenerate coverage and attestation");
  let contract: ReturnType<typeof parseFrContract>;
  try { contract = parseFrContract(source.body, actual); }
  catch (error) { return { findings: [...findings, String(error)], fullCoverage: false, required: [] }; }
  if ((coverage.scope === "full" || coverage.frd.attestationCommentId) && !frdAttestationValid(source, coverage, evidence)) findings.push("full FR/TP coverage needs fetched authorized same-issue source attestation bound to this complete FRD snapshot");
  const seen = new Set<string>();
  const issueApi = source.url.replace("https://github.com/", "https://api.github.com/repos/");
  // 來源確認留言綁定目前的 issue 與 FRD；它早於舊報告，才代表 PM 當時驗的是同一份契約。
  const attestedBefore = (reportId: number) => frdAttestationValid(source, coverage, evidence) && (coverage.frd.attestationCommentId ?? Infinity) < reportId;
  function checkCarry(id: string, prefix: "FR" | "TP", item: Carry): void {
    findings.push(...lintCarry({
      id, item, issueApi, context: carry, recheck: evidence[item.recheckCommentId],
      recheckPasses: engineerPass(source, actual, item.recheckCommentId, id, prefix, evidence),
      passes: text => passedOriginalRows(text, id, prefix), notContradicted: text => passedOriginalRows(text, id, prefix, true), hasResultTable: hasFrResultTable,
      declaredInDraft: draftDeclaresCarryover(contractLines(body), id), contractAttestedBefore: attestedBefore,
    }));
  }
  function checkSteps(id: string, entries: { number: number; sha256: string }[], requiredIds: string[]): void {
    const used = new Set<number>();
    for (const entry of entries) {
      if (used.has(entry.number)) findings.push(`${id} repeats PM step ${entry.number}`);
      used.add(entry.number);
      const line = steps.get(entry.number);
      if (!line || contractDigest(line) !== entry.sha256) findings.push(`${id} PM step ${entry.number} missing or changed`);
      for (const required of [id, ...requiredIds]) if (line && !new RegExp(`\\b${required}\\b`).test(line)) findings.push(`${id} must explicitly map ${required} in PM step ${entry.number}`);
    }
  }
  for (const item of coverage.dispositions) {
    const id = item.requirementId;
    if (seen.has(id)) findings.push(`duplicate disposition ${id}`);
    seen.add(id);
    if (!contract.required.includes(id)) findings.push(`unknown or nonrequired FR ${id}`);
    if (item.kind === "pending") { if (coverage.scope === "full") findings.push(`${id} remains pending; cannot hand off as full issue`); continue; }
    if (item.kind === "prior-pm-pass") {
      if (contract.engineeringOnly.has(id)) findings.push(`${id} requires source-classified engineering evidence, not a carried PM PASS`);
      checkCarry(id, "FR", item);
      continue;
    }
    if (item.kind === "engineering-only") {
      if (!contract.engineeringOnly.has(id)) findings.push(`${id} is not explicitly engineering-only in original source`);
      if (!engineerPass(source, actual, item.commentId, id, "FR", evidence)) findings.push(`${id} needs fetched engineer PASS evidence bound to original issue and FRD`);
    } else {
      if (contract.engineeringOnly.has(id)) findings.push(`${id} requires source-classified engineering evidence, not PM steps`);
      checkSteps(id, item.steps, []);
    }
  }
  for (const id of contract.required) if (!seen.has(id)) findings.push(`missing disposition ${id}`);
  const seenTp = new Set<string>();
  for (const item of coverage.testPoints) {
    const id = item.testPointId, original = contract.testPoints.get(id);
    if (seenTp.has(id)) findings.push(`duplicate test point disposition ${id}`);
    seenTp.add(id);
    if (!original) findings.push(`unknown original TP ${id}`);
    if (!original || new Set(item.requirementIds).size !== item.requirementIds.length || [...item.requirementIds].sort().join(",") !== [...original].sort().join(",")) findings.push(`${id} mapping differs from original FRD`);
    if (item.kind === "pending") { if (coverage.scope === "full") findings.push(`${id} remains pending; cannot hand off as full issue`); continue; }
    if (item.kind === "prior-pm-pass") {
      if (original?.every(frId => contract.engineeringOnly.has(frId))) findings.push(`${id} requires source-classified engineering evidence, not a carried PM PASS`);
      checkCarry(id, "TP", item);
      continue;
    }
    if (item.kind === "engineering-only") {
      if (!original || !original.every(frId => contract.engineeringOnly.has(frId) && coverage.dispositions.some(row => row.requirementId === frId && row.kind === "engineering-only"))) findings.push(`${id} is not wholly source-classified engineering-only`);
      if (!engineerPass(source, actual, item.commentId, id, "TP", evidence)) findings.push(`${id} needs fetched engineer PASS evidence bound to original issue and FRD`);
    } else {
      if (original?.every(frId => contract.engineeringOnly.has(frId))) findings.push(`${id} requires source-classified engineering evidence, not PM steps`);
      checkSteps(id, item.steps, original ?? []);
      for (const frId of original ?? []) {
        const parent = coverage.dispositions.find(row => row.requirementId === frId);
        if (!parent || parent.kind !== "pm-steps" || item.steps.some(entry => !parent.steps.some(p => p.number === entry.number && p.sha256 === entry.sha256))) findings.push(`${id} PM steps must be included in original ${frId} plan`);
      }
    }
  }
  for (const id of contract.testPoints.keys()) if (!seenTp.has(id)) findings.push(`missing test point disposition ${id}`);
  return { findings, fullCoverage: findings.length === 0 && coverage.scope === "full", required: contract.required };
}
