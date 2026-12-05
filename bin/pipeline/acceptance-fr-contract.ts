/** Explicit original FR/TP contracts; local snapshots alone never authorize closure. */
import { createHash } from "node:crypto";
import { z } from "zod";

export const contractDigest = (text: string): string => createHash("sha256").update(text).digest("hex");
export const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const docUrl = z.string().regex(/^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]+$/);
const identity = {
  url: docUrl,
  tabId: z.string().trim().min(1),
  revisionId: z.string().trim().min(1),
  nativeBodySha256: sha256Schema,
  normalizedTextSha256: sha256Schema,
};
export const reviewedFrdSnapshotSchema = z.object({
  schemaVersion: z.literal(1), kind: z.literal("reviewed-frd-snapshot"),
  ...identity, body: z.string().min(1),
}).strict();
export type ReviewedFrdSnapshot = z.infer<typeof reviewedFrdSnapshotSchema>;
/** Published snapshot normalization: preserves all nonempty wording/order, strips Markdown presentation only. */
export function normalizedFrdText(body: string): string {
  return body.replace(/\r\n/g, "\n").split("\n").map(line => line
    .replace(/^\s*#{1,6}\s+/, "").replace(/^\s*[-*+]\s+/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, "$1")
    .replace(/\*\*/g, "").replace(/`/g, "").trim()).filter(Boolean).join("\n") + "\n";
}

export const frdReferenceSchema = z.object({
  ...identity, sha256: sha256Schema, attestationCommentId: z.number().int().positive().optional(),
}).strict();
export type FrdReference = z.infer<typeof frdReferenceSchema>;

/** Formatting and embedded examples are not normative source declarations. */
export function contractLines(body: string): string[] {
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
const cells = (line: string): string[] => {
  if (!/^\|.*\|\s*$/.test(line)) throw new Error("original FR table requires complete leading/trailing pipes");
  return line.trim().split("|").slice(1, -1).map(cell => cell.trim());
};
export function originalIds(text: string, prefix: "FR" | "TP"): string[] {
  const ids = text.split(/[、,，]/).map(id => id.trim());
  if (!ids.length || ids.some(id => !new RegExp(`^${prefix}-\\d{3}$`).test(id)) || new Set(ids).size !== ids.length) throw new Error(`invalid or duplicate ${prefix} identifiers`);
  return ids;
}
function declaredRange(text: string, prefix: "FR" | "TP"): string[] {
  const ranges = [...text.matchAll(new RegExp(`(?<![A-Za-z0-9_-])${prefix}-(\\d{3})[～–]${prefix}-(\\d{3})(?![A-Za-z0-9_-])`, "g"))];
  if (ranges.length !== 1) throw new Error(`original contract needs one explicit ${prefix} range`);
  const first = Number(ranges[0][1]), last = Number(ranges[0][2]);
  if (first < 1 || last < first || last - first > 999) throw new Error(`invalid ${prefix} range`);
  return Array.from({ length: last - first + 1 }, (_, i) => `${prefix}-${String(first + i).padStart(3, "0")}`);
}
const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().every((id, i) => id === [...b].sort()[i]);
export interface FrContract { required: string[]; engineeringOnly: Set<string>; testPoints: Map<string, string[]> }
export function parseFrContract(issueBody: string, snapshot: ReviewedFrdSnapshot): FrContract {
  const lines = contractLines(issueBody);
  const headers = lines.flatMap((line, index) => /^\|\s*FR ID\s*\|/.test(line) ? [index] : []);
  if (headers.length !== 1) throw new Error("original issue needs exactly one normative FR ID table");
  const index = headers[0];
  let start = index - 1;
  while (start >= 0 && !/^#{1,6}\s/.test(lines[start])) start--;
  const declaration = lines.slice(start + 1, index).join("\n");
  if ((declaration.match(/各列均\s+Required=yes\b/g) ?? []).length !== 1 || /Required\s*=\s*(?!yes\b)\S+/i.test(declaration)) throw new Error("original FR table needs an unambiguous same-section Required=yes declaration");
  const expectedFr = declaredRange(declaration, "FR"), expectedTp = declaredRange(declaration, "TP");
  const header = cells(lines[index]), delimiter = cells(lines[index + 1] ?? "");
  if (delimiter.length !== header.length || !delimiter.every(cell => /^:?-{3,}:?$/.test(cell))) throw new Error("original FR table needs a valid delimiter row");
  const summary = header.indexOf("Given／When／Then 摘要"), mode = header.indexOf("驗收方式"), requiredColumn = header.indexOf("Required");
  if (summary < 0 || new Set(header).size !== header.length) throw new Error("original FR table needs unique columns and the complete summary");
  const required: string[] = [], engineeringOnly = new Set<string>();
  for (let i = index + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) {
      if (lines[i].includes("|")) throw new Error("original FR table has unsupported continuation");
      break;
    }
    const row = cells(lines[i]);
    if (row.length !== header.length || row.some(cell => !cell) || (requiredColumn >= 0 && row[requiredColumn] !== "yes") || /Required\s*=\s*(?!yes\b)\S+/i.test(row.join(" "))) throw new Error("invalid or contradictory original FR row");
    const ids = originalIds(row[0], "FR");
    for (const id of ids) {
      if (required.includes(id)) throw new Error(`duplicate original requirement ${id}`);
      required.push(id);
      if (mode >= 0 ? row[mode] === "僅工程驗收" : /（工程驗收項）$/.test(row[summary])) engineeringOnly.add(id);
    }
  }
  if (!sameSet(required, expectedFr)) throw new Error("original FR rows differ from declared required range");
  const sourceSections = lines.flatMap((line, i) => /^## 附錄 A[：:]需求來源$/.test(line) ? [i] : []);
  if (sourceSections.length !== 1) throw new Error("original issue needs one normative source appendix");
  const appendixStart = sourceSections[0] + 1;
  let appendixEnd = appendixStart;
  while (appendixEnd < lines.length && !/^#{1,2}\s/.test(lines[appendixEnd])) appendixEnd++;
  const links = lines.slice(appendixStart, appendixEnd).join("\n").matchAll(/\[正式需求 FRD[^\]]*\]\(([^)]+)\)/g);
  const urls = [...links].map(match => match[1]);
  if (urls.length !== 1 || !docUrl.safeParse(urls[0]).success || urls[0] !== snapshot.url) throw new Error("FRD snapshot must match the unique official source document link");
  const frdLines = contractLines(snapshot.body), frHeadings: string[] = [], testPoints = new Map<string, string[]>();
  for (let i = 0; i < frdLines.length; i++) {
    const line = frdLines[i];
    if (!/^### (?:FR|TP)-/.test(line)) continue;
    let end = i + 1;
    while (end < frdLines.length && !/^#{1,3}\s/.test(frdLines[end])) end++;
    const content = frdLines.slice(i + 1, end).join("\n").trim();
    const fr = line.match(/^### (FR-\d{3})\s+\S/);
    if (fr) { if (!content || frHeadings.includes(fr[1])) throw new Error("empty or duplicate normative FR section"); frHeadings.push(fr[1]); continue; }
    const tp = line.match(/^### (TP-\d{3})（對應 ([^）]+)）$/);
    if (!tp || testPoints.has(tp[1]) || !["條件：", "操作：", "預期結果："].every(label => new RegExp(`^\\s*(?:[-*+]\\s*)?${label}[ \t]*\\S[^\\n]*$`, "m").test(content))) throw new Error("invalid, incomplete or duplicate normative TP section");
    const mappings = originalIds(tp[2], "FR");
    if (mappings.some(id => !required.includes(id))) throw new Error(`unknown FR mapping in ${tp[1]}`);
    testPoints.set(tp[1], mappings);
  }
  if (!sameSet(frHeadings, expectedFr) || !sameSet([...testPoints.keys()], expectedTp)) throw new Error("FRD normative FR/TP sections differ from original declared ranges");
  if (required.some(id => ![...testPoints.values()].some(ids => ids.includes(id)))) throw new Error("original requirement has no normative TP mapping");
  return { required: required.sort(), engineeringOnly, testPoints };
}
/** Includes source identity and all captured bytes; attestation ID is not part of the content. */
export function frdBindingDigest(issueBody: string, source: ReviewedFrdSnapshot): string {
  return contractDigest(JSON.stringify([contractDigest(issueBody), source.url, source.tabId, source.revisionId, source.nativeBodySha256, source.normalizedTextSha256, contractDigest(source.body)]));
}
/** V2 reports require exact identifiers in an explicit column, never incidental prose. */
export function passedOriginalRows(body: string, id: string, prefix: "FR" | "TP", allowMissing = false): boolean {
  const lines = contractLines(body), results: string[] = [];
  for (let i = 0; i < lines.length - 1; i++) {
    const text = lines[i].trim();
    const candidate = text.replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
    // Unsupported optional-outer-pipe tables must not hide a contradictory result.
    if (candidate.includes(`${prefix} ID`) && !/^\|.*\|$/.test(text)) return false;
    if (!/^\|.*\|$/.test(text)) continue;
    const header = cells(text), column = header.indexOf(`${prefix} ID`), result = header.indexOf("結果");
    if (column < 0) {
      // Once a real unrelated table header is recognized, its data is not new headers.
      let unrelatedDelimiter: string[];
      try { unrelatedDelimiter = cells((lines[i + 1] ?? "").trim()); } catch { continue; }
      if (unrelatedDelimiter.length === header.length && unrelatedDelimiter.every(cell => /^:?-{3,}:?$/.test(cell))) {
        i += 2;
        while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) i++;
        i--;
      }
      continue;
    }
    if (result < 0) return false;
    if (new Set(header).size !== header.length) return false;
    let delimiter: string[];
    try { delimiter = cells(lines[i + 1].trim()); } catch { return false; }
    if (delimiter.length !== header.length || !delimiter.every(cell => /^:?-{3,}:?$/.test(cell))) return false;
    i += 2;
    for (; i < lines.length && lines[i].trim().startsWith("|"); i++) {
      try { const row = cells(lines[i].trim()); const ids = originalIds(row[column] ?? "", prefix); if (ids.includes(id)) results.push(row.length === header.length ? row[result] : "invalid"); }
      catch { return false; }
    }
    // A mixed Markdown continuation is not an unrelated paragraph/end-of-table.
    if (i < lines.length && lines[i].trim() && lines[i].includes("|")) return false;
    i--;
  }
  return results.length > 0 ? results.every(result => result === "PASS") : allowMissing;
}
