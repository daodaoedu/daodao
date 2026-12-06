/**
 * 局部重驗時沿用 PM 先前判 PASS 的項目。AC 表格（v1）與 FR／TP（v2）共用同一套條件，
 * 各自只提供「怎麼讀結果列」。所有輸入都要由呼叫端從 GitHub 讀回；讀不到就不接受。
 */
import { z } from "zod";

export const PM_LOGIN = "peggy1213-create";
export type PmReport = { id: number; body: string; user?: { login?: string }; issue_url?: string; created_at?: string };
export type MergedPr = { repo: string; number: number; merged_at: string };
export type RecheckEvidence = { body: string; issue_url: string; permission: string; created_at?: string };
export type CarryContext = {
  reports: PmReport[];
  /** 原始 issue 內文最後編輯時間；null = 從未編輯；undefined = 沒讀到。 */
  contractEditedAt?: string | null;
  /** 提到這張 issue 且已合併的 PR；undefined = 沒讀到。 */
  mergedPrs?: MergedPr[];
};

export const carryFields = {
  kind: z.literal("prior-pm-pass"),
  reportId: z.number().int().positive(),
  unaffected: z.string().trim().min(10),
  recheckCommentId: z.number().int().positive(),
};
export type Carry = { reportId: number; unaffected: string; recheckCommentId: number };

const reportMarker = /<!--\s*daodao:acceptance-report spec=(\d+) result=(PASS|FAIL|BLOCKED)\s*-->/g;
const time = (value?: string | null): number => (value ? Date.parse(value) : Number.NaN);

export function lintCarry(input: {
  id: string;
  item: Carry;
  issueApi: string;
  context: CarryContext;
  recheck?: RecheckEvidence;
  /** 這則工程留言綁定目前的原始契約，且該項有 PASS 列。 */
  recheckPasses: boolean;
  /** 該項在這份報告的結果列全部是 PASS（沒有列不算）。 */
  passes: (body: string) => boolean;
  /** 該項在這份報告沒有非 PASS 的列（沒有列算通過；讀不懂的表不算）。 */
  notContradicted: (body: string) => boolean;
  /** 這份報告有讀得懂的逐項結果表。 */
  hasResultTable: (body: string) => boolean;
  /** 交接稿有一行同時寫「沿用先前 PM 驗收」與這個編號。 */
  declaredInDraft: boolean;
  /** v2：來源確認留言在舊報告之前就綁定了目前的 issue 與 FRD。v1 不用。 */
  contractAttestedBefore?: (reportId: number) => boolean;
}): string[] {
  const { id, item, issueApi, context } = input;
  const findings: string[] = [];
  const mine = (report: PmReport) => report.user?.login === PM_LOGIN && report.issue_url === issueApi;
  const prior = context.reports.find(report => report.id === item.reportId);
  const priorAt = time(prior?.created_at);
  if (!prior || !mine(prior) || [...prior.body.matchAll(reportMarker)].length !== 1 || Number.isNaN(priorAt)) {
    return [`${id} prior PASS needs a fetched PM report on this issue`];
  }
  if (!input.passes(prior.body)) findings.push(`${id} has no complete PASS rows in prior PM report ${item.reportId}`);

  for (const later of context.reports) {
    if (later.id <= item.reportId || !mine(later)) continue;
    // 沒有結果表的報告（只用文字描述）看不出推翻了哪幾項，一律當作推翻。
    if (!input.hasResultTable(later.body) || !input.notContradicted(later.body)) findings.push(`${id} prior PASS is superseded by a later non-PASS row in PM report ${later.id}`);
  }

  // PM 當時驗的必須是現在這份契約。
  if (input.contractAttestedBefore) {
    if (!input.contractAttestedBefore(item.reportId)) findings.push(`${id} prior PASS needs a source attestation of the current issue and FRD posted before that report`);
  } else if (context.contractEditedAt === undefined) {
    findings.push(`${id} prior PASS cannot be carried: the original contract's edit time was not fetched`);
  } else if (context.contractEditedAt !== null && !(time(context.contractEditedAt) <= priorAt)) {
    findings.push(`${id} prior PASS predates an edit to the original contract; the PM must re-test it`);
  }

  // 舊報告之後合併的 PR 都要在理由裡點名，工程重跑也要晚於最後一個。
  let latestChange = priorAt;
  if (context.mergedPrs === undefined) {
    findings.push(`${id} prior PASS cannot be carried: merged pull requests for this issue were not fetched`);
  } else {
    for (const pr of context.mergedPrs) {
      const mergedAt = time(pr.merged_at);
      if (!(mergedAt > priorAt)) continue;
      latestChange = Math.max(latestChange, mergedAt);
      const name = `${pr.repo}#${pr.number}`;
      if (!new RegExp(`(?<![A-Za-z0-9_-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![0-9])`).test(item.unaffected)) findings.push(`${id} carry-over reason must say why ${name}, merged after that report, does not affect it`);
    }
  }
  const recheckAt = time(input.recheck?.created_at);
  if (!input.recheck || input.recheck.issue_url !== issueApi || !["write", "maintain", "admin"].includes(input.recheck.permission) || !input.recheckPasses) {
    findings.push(`${id} prior PASS needs an engineer recheck bound to original source with a PASS row`);
  } else if (!(recheckAt > latestChange)) {
    findings.push(`${id} engineer recheck must be posted after that report and after the last merged pull request for this issue`);
  }

  if (!input.declaredInDraft) findings.push(`${id} must be listed in the handoff as 沿用先前 PM 驗收 so the PM can object`);
  return findings;
}

export function draftDeclaresCarryover(lines: string[], id: string): boolean {
  const pattern = new RegExp(`(?<![A-Za-z0-9_-])${id}(?![A-Za-z0-9_-])`);
  return lines.some(line => line.includes("沿用先前 PM 驗收") && pattern.test(line));
}
