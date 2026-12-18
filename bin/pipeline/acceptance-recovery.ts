import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PM_LOGIN } from "./types.js";
import { z } from "zod";
import {
  acceptanceScenarioSchema, existingLedger, privateFile, requirePrivateStateDirectory,
  runScenarioOperation, scenarioDigest, type Ledger,
} from "./acceptance-scenario.js";

type Claim = Ledger["reservations"][number];
type Lookup = (path: string) => unknown;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const timestamp = z.string().datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)));
const binding = { issue: z.string(), generation: z.string(), contractDigest: z.string() };
const approval = z.object({
  ...binding, approved: z.literal(true), commentId: z.number().int().positive().safe(),
  author: z.string().min(1), bodySha256: z.string(), cleanupSha256: z.string(),
}).strict();
const cleanup = z.object({
  ...binding, checkedAt: timestamp, result: z.literal("pass"),
  observations: z.array(z.string().trim().min(1)).min(1),
}).strict();
function matches(row: Claim, data: z.infer<typeof cleanup> | z.infer<typeof approval>) {
  return row.issue === data.issue && row.generation === data.generation && row.contractDigest === data.contractDigest;
}
function read(dir: string, file: string) {
  requirePrivateStateDirectory(dir);
  const path = join(dir, file);
  if (!privateFile(path, 1024 * 1024)) throw new Error("unsafe file");
  return readFileSync(path, "utf8");
}
export const githubLookup: Lookup = path => JSON.parse(execFileSync("gh", ["api", "--hostname", "github.com", "repos/daodaoedu/daodao/issues/" + path],
  { encoding: "utf8", timeout: 12000, stdio: ["ignore", "pipe", "pipe"] }));

// A local reviewer must have approved this exact generation, PM report and cleanup readback.
// Never execute instructions from contracts or GitHub. The existing release path rechecks under lock.
export function reconcile(dir: string, lookup: Lookup, apply: boolean, only?: ReadonlySet<string>) {
  requirePrivateStateDirectory(dir);
  const ledger = existingLedger(dir);
  const contracts = join(dir, "contracts"), approved = join(dir, "approved");
  const states = new Map<string, unknown>();
  function fetch(path: string) {
    if (!states.has(path)) states.set(path, lookup(path));
    return states.get(path);
  }
  return ledger.reservations.filter(row => row.state === "retained" && (!only || only.has(row.contractDigest))).map(row => {
    const { issue, generation, taskOwner, contractDigest } = row;
    const archived = existsSync(join(contracts, contractDigest + ".json"));
    const approvalPresent = existsSync(join(approved, contractDigest + ".json"));
    const report = { issue, generation, taskOwner, contractDigest, archived, approvalPresent,
      reviewDue: Date.parse(row.reviewAt) <= Date.now(), resources: row.resources.map(r => ({ type: r.type, usage: r.usage })) };
    let status = "github-unavailable";
    try {
      const remote = z.object({ html_url: z.literal(issue), state: z.string(), state_reason: z.string().nullable(), closed_at: timestamp.nullable() })
        .parse(fetch(issue.split("/").at(-1)!));
      if (remote.state !== "closed" || remote.state_reason !== "completed" || !remote.closed_at
          || !(Date.parse(remote.closed_at) >= Date.parse(row.acquiredAt))) return { ...report, status: "not-completed" };
      if (!archived) return { ...report, status: "contract-missing" };
      status = "contract-invalid";
      const contract = acceptanceScenarioSchema.parse(JSON.parse(read(contracts, contractDigest + ".json")));
      if (scenarioDigest(contract) !== contractDigest || contract.issue !== issue || contract.generation !== generation
          || contract.taskOwner !== taskOwner || contract.retention.reviewAt !== row.reviewAt
          || JSON.stringify(contract.resources) !== JSON.stringify(row.resources)) return { ...report, status };
      if (!approvalPresent) return { ...report, status: "approval-missing" };
      status = "approval-invalid";
      const approvalText = read(approved, contractDigest + ".json");
      const ok = approval.parse(JSON.parse(approvalText));
      if (!matches(row, ok)) return { ...report, status };
      status = "cleanup-invalid";
      const name = contractDigest + ".cleanup.json";
      const raw = read(approved, name);
      const proof = cleanup.parse(JSON.parse(raw));
      if (!matches(row, proof) || sha(raw) !== ok.cleanupSha256 || Date.parse(proof.checkedAt) < Date.parse(remote.closed_at)
          || Date.parse(proof.checkedAt) > Date.now()) return { ...report, status };
      status = "report-unverified";
      const url = issue + "#issuecomment-" + ok.commentId;
      const comment = z.object({ html_url: z.literal(url), created_at: timestamp, user: z.object({ login: z.literal(ok.author) }), body: z.string() })
        .parse(fetch("comments/" + ok.commentId));
      const marker = /^<!-- daodao:acceptance-report spec=(\d+) result=PASS -->(?:\r?\n|$)/.exec(comment.body);
      if (ok.author !== PM_LOGIN || sha(comment.body) !== ok.bodySha256 || !marker || Date.parse(comment.created_at) < Date.parse(row.acquiredAt)
          || Date.parse(proof.checkedAt) < Date.parse(comment.created_at)
          || (comment.body.match(/<!--\s*daodao:acceptance-report\b/g) ?? []).length !== 1)
        return { ...report, status };
      if (!apply) return { ...report, status: "ready" };
      status = "approval-changed";
      if (read(approved, contractDigest + ".json") !== approvalText || read(approved, name) !== raw)
        return { ...report, status };
      const result = runScenarioOperation("release", contract, dir, { release: {
        outcome: "accepted", outcomeEvidence: url, cleanupEvidence: join(approved, name),
      } });
      return { ...report, status: result.status === "RELEASED" ? "released" : result.reason ?? "blocked" };
    } catch { return { ...report, status }; }
  });
}
