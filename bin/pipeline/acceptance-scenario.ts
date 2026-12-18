import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { z } from "zod";
import { actorPreflightContractSchema } from "./acceptance-actor-preflight.js";

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100);
const reference = z.string().trim().min(1).max(2000);
const issue = z.string().regex(/^https:\/\/github\.com\/daodaoedu\/daodao\/issues\/[1-9]\d*$/);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidTypes = ["account", "practice", "survey"] as const;
const numericTypes = ["organization", "program", "cohort", "practice-template", "comment-template", "checkin", "owner-invitation", "invitation-request"] as const;
const namespaceTypes = ["survey-response", "cohort-comments", "comment-template-namespace", "ai-summary-generation", "rate-limit-bucket", "bug-report-namespace", "organization-namespace"] as const;
const resourceSchema = z.object({
  environment: z.literal("dev"),
  type: z.enum([...uuidTypes, ...numericTypes, ...namespaceTypes]),
  id: z.string().min(1).max(100),
  usage: z.enum(["read", "write", "consume"]),
}).strict().superRefine((resource, context) => {
  // One canonical ID form per table prevents an internal numeric alias bypassing a UUID claim.
  const valid = uuidTypes.some(type => type === resource.type) ? uuid.test(resource.id)
    : numericTypes.some(type => type === resource.type) ? /^[1-9]\d*$/.test(resource.id)
    : /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(resource.id);
  if (!valid) context.addIssue({ code: z.ZodIssueCode.custom, path: ["id"], message: "resource ID does not match its kind" });
}).transform(resource => ({ ...resource, id: resource.id.toLowerCase() }));
const resourcesSchema = z.array(resourceSchema).min(1).max(200)
  .refine(items => new Set(items.map(item => resourceKey(item))).size === items.length, "duplicate resource");
const procedure = z.object({ instructions: z.string().trim().min(1).max(10000), evidenceRef: reference }).strict();

/** A contract records expectations and procedures; it never executes references or proves readiness. */
export const acceptanceScenarioSchema = z.object({
  kind: z.literal("acceptance-scenario"), version: z.literal(1), issue,
  generation: slug, taskOwner: slug,
  actors: z.array(actorPreflightContractSchema).min(1).max(20)
    .refine(items => new Set(items.map(item => item.accountId.toLowerCase())).size === items.length, "duplicate actor"),
  resources: resourcesSchema,
  prerequisites: z.array(z.object({ description: z.string().trim().min(1).max(2000), evidenceRef: reference }).strict()).min(1).max(100),
  retention: z.object({ retainUntil: z.literal("pm-accepted"), reviewAt: z.string().datetime({ offset: true }) }).strict(),
  cleanup: procedure, rebuild: procedure,
}).strict();
export type AcceptanceScenario = z.infer<typeof acceptanceScenarioSchema>;
export type ScenarioOperation = "validate" | "acquire" | "check" | "release";
export type ReleaseRecord = { outcome: "accepted" | "cancelled"; outcomeEvidence: string; cleanupEvidence: string };
export type ScenarioReport = {
  checkedAt: string;
  status: "VALID" | "RESERVED" | "RETAINED" | "RELEASED" | "BLOCKED";
  readiness: "NOT_VERIFIED";
  contractDigest: string | null;
  reviewDue?: boolean;
  reason?: string;
  conflicts?: { issue: string; generation: string; resource: string }[];
};
const releaseSchema = z.object({
  outcome: z.enum(["accepted", "cancelled"]), outcomeEvidence: reference, cleanupEvidence: reference,
}).strict();
const reservationSchema = z.object({
  issue, generation: slug, taskOwner: slug, contractDigest: z.string().regex(/^[a-f0-9]{64}$/),
  resources: resourcesSchema, acquiredAt: z.string().datetime({ offset: true }), reviewAt: z.string().datetime({ offset: true }),
  state: z.enum(["retained", "released"]),
  release: releaseSchema.extend({ releasedAt: z.string().datetime({ offset: true }) }).strict().optional(),
}).strict().superRefine((row, context) => {
  if ((row.state === "released") !== (row.release !== undefined)) context.addIssue({ code: z.ZodIssueCode.custom, message: "invalid release state" });
});
const ledgerSchema = z.object({
  version: z.literal(1), reservations: z.array(reservationSchema).max(100000),
}).strict().superRefine((ledger, context) => {
  const keys = ledger.reservations.map(row => `${row.issue}\n${row.generation}`);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate generation" });
  const held = new Map<string, string[]>();
  for (const row of ledger.reservations.filter(item => item.state === "retained")) {
    for (const resource of row.resources) {
      const usages = held.get(resourceKey(resource)) ?? [];
      if (usages.length && (resource.usage !== "read" || usages.some(usage => usage !== "read"))) {
        context.addIssue({ code: z.ZodIssueCode.custom, message: "conflicting retained resources" });
      }
      usages.push(resource.usage); held.set(resourceKey(resource), usages);
    }
  }
});
export type Ledger = z.infer<typeof ledgerSchema>;

export function resourceKey(resource: z.infer<typeof resourceSchema>): string {
  return `${resource.environment}:${resource.type}:${resource.id}`;
}
export function scenarioDigest(contract: AcceptanceScenario): string {
  return createHash("sha256").update(JSON.stringify(contract)).digest("hex");
}

function regularFile(path: string): boolean {
  const stat = lstatSync(path);
  return stat.isFile() && !stat.isSymbolicLink();
}
export function privateFile(path: string, maxBytes: number): boolean {
  const stat = lstatSync(path);
  return regularFile(path) && typeof process.getuid === "function" && stat.uid === process.getuid()
    && (stat.mode & 0o077) === 0 && stat.nlink === 1 && stat.size <= maxBytes;
}
function pathPresent(path: string): boolean {
  try { lstatSync(path); return true; }
  catch (error) { if (error instanceof Error && "code" in error && error.code === "ENOENT") return false; throw error; }
}

export type MutationResource = Omit<z.infer<typeof resourceSchema>, "usage">;
export const cleanupAuthorizationSchema = z.object({
  issue, generation: slug, contractDigest: z.string().regex(/^[a-f0-9]{64}$/),
  operation: z.enum(["cleanup", "rebuild", "seed", "reset", "dry-run"]),
  outcome: z.enum(["accepted", "cancelled"]), outcomeEvidence: reference,
}).strict();
export type CleanupAuthorization = z.infer<typeof cleanupAuthorizationSchema>;
type MutationConflict = { issue: string; generation: string; resource: string };
export class AcceptanceMutationBlocked extends Error {
  constructor(public readonly reason: string, public readonly conflicts: MutationConflict[] = []) {
    super(`acceptance mutation blocked: ${reason}`);
    this.name = "AcceptanceMutationBlocked";
  }
}

export function defaultAcceptanceReservationStateDirectory(): string {
  const configured = process.env.DAODAO_ACCEPTANCE_STATE_DIR;
  if (configured !== undefined && !configured.trim()) throw new AcceptanceMutationBlocked("invalid-state-directory");
  return configured ?? join(homedir(), ".daodao", "acceptance-reservations", "dev");
}

export function existingLedger(stateDir: string): Ledger {
  const marker = join(stateDir, ".initialized"), file = join(stateDir, "ledger.json");
  if (!pathPresent(marker) || !privateFile(marker, 100)
      || readFileSync(marker, "utf8") !== "acceptance-reservations-v1\n") throw new AcceptanceMutationBlocked("invalid-state-marker");
  if (!pathPresent(file) || !privateFile(file, 10 * 1024 * 1024)) throw new AcceptanceMutationBlocked("unsafe-or-missing-ledger");
  const parsed = ledgerSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new AcceptanceMutationBlocked("invalid-ledger");
  return parsed.data;
}

export function requirePrivateStateDirectory(stateDir: string): void {
  const stat = lstatSync(stateDir);
  if (!stat.isDirectory() || stat.isSymbolicLink() || typeof process.getuid !== "function"
      || stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) throw new AcceptanceMutationBlocked("unsafe-state-directory");
}

// Called under the ledger lock. Publish a complete, digest-bound file without replacing
// any existing entry. An interrupted ledger update may leave a reusable backup.
function archiveContract(stateDir: string, contract: AcceptanceScenario): void {
  const directory = join(stateDir, "contracts");
  if (!pathPresent(directory)) mkdirSync(directory, { mode: 0o700 });
  requirePrivateStateDirectory(directory);
  const destination = join(directory, scenarioDigest(contract) + ".json");
  const content = JSON.stringify(contract) + "\n";
  if (pathPresent(destination)) {
    if (!privateFile(destination, Buffer.byteLength(content)) || (lstatSync(destination).mode & 0o777) !== 0o600
        || readFileSync(destination, "utf8") !== content) throw new AcceptanceMutationBlocked("unsafe-contract-archive");
    return;
  }
  const temporary = join(directory, ".contract-" + randomUUID() + ".tmp");
  writeFileSync(temporary, content, { mode: 0o600, flag: "wx" });
  try {
    if ((lstatSync(temporary).mode & 0o777) !== 0o600) throw new AcceptanceMutationBlocked("unsafe-contract-archive");
    linkSync(temporary, destination);
  } finally {
    unlinkSync(temporary);
  }
}

/** Explicit initialization never repairs or replaces an existing state file. */
export function initializeAcceptanceStateDirectory(directory: string): void {
  const stateDir = resolve(directory), lock = join(stateDir, ".lock");
  let locked = false;
  try {
    if (!pathPresent(stateDir)) mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    requirePrivateStateDirectory(stateDir);
    try { mkdirSync(lock, { mode: 0o700 }); locked = true; }
    catch { throw new AcceptanceMutationBlocked("state-locked"); }
    const marker = join(stateDir, ".initialized"), file = join(stateDir, "ledger.json");
    if (pathPresent(marker) || pathPresent(file)) { existingLedger(stateDir); return; }
    if (readdirSync(stateDir).some(name => name !== ".lock")) throw new AcceptanceMutationBlocked("state-not-empty");
    writeFileSync(marker, "acceptance-reservations-v1\n", { mode: 0o600, flag: "wx" });
    writeFileSync(file, JSON.stringify({ version: 1, reservations: [] }) + "\n", { mode: 0o600, flag: "wx" });
  } catch (error) {
    if (error instanceof AcceptanceMutationBlocked) throw error;
    throw new AcceptanceMutationBlocked("state-unreadable-or-unwritable");
  } finally {
    if (locked) { try { rmdirSync(lock); } catch { /* A nonempty lock is retained for manual investigation. */ } }
  }
}

/** The same lock used by lease writers remains held until the entire mutation completes. */
export async function withAcceptanceMutationGuard<T>(
  resources: MutationResource[],
  directory: string,
  run: (assertUnreserved: (more: MutationResource[]) => void) => Promise<T>,
  options: { authorization?: CleanupAuthorization; operation?: CleanupAuthorization["operation"] } = {},
): Promise<T> {
  const stateDir = resolve(directory), lock = join(stateDir, ".lock");
  let locked = false;
  let ledger: Ledger;
  let permitted: string | undefined;
  try {
    if (!Array.isArray(resources) || resources.length === 0) throw new AcceptanceMutationBlocked("invalid-mutation-resources");
    requirePrivateStateDirectory(stateDir);
    try { mkdirSync(lock, { mode: 0o700 }); locked = true; }
    catch { throw new AcceptanceMutationBlocked("state-locked"); }
    ledger = existingLedger(stateDir);
    if (options.authorization !== undefined) {
      const authorization = cleanupAuthorizationSchema.safeParse(options.authorization);
      if (!authorization.success || authorization.data.operation !== options.operation) {
        throw new AcceptanceMutationBlocked("invalid-cleanup-authorization");
      }
      const approved = authorization.data;
      const row = ledger.reservations.find(row => row.issue === approved.issue && row.generation === approved.generation);
      if (!row || row.state !== "retained" || row.contractDigest !== approved.contractDigest) {
        throw new AcceptanceMutationBlocked("cleanup-authorization-mismatch");
      }
      permitted = `${row.issue}\n${row.generation}`;
    }
  } catch (error) {
    if (locked) { try { rmdirSync(lock); } catch { /* No takeover or recursive removal. */ } }
    if (error instanceof AcceptanceMutationBlocked) throw error;
    throw new AcceptanceMutationBlocked("state-unreadable-or-unwritable");
  }
  const assertUnreserved = (more: MutationResource[]) => {
    if (!Array.isArray(more) || more.length > 10000) throw new AcceptanceMutationBlocked("invalid-mutation-resources");
    const keys = new Set<string>();
    for (const item of more) {
      const parsed = resourceSchema.safeParse({ ...item, usage: "write" });
      if (!parsed.success) throw new AcceptanceMutationBlocked("invalid-mutation-resources");
      keys.add(resourceKey(parsed.data));
    }
    const conflicts: MutationConflict[] = [];
    for (const row of ledger.reservations.filter(row => row.state === "retained")) {
      if (`${row.issue}\n${row.generation}` === permitted) continue;
      for (const held of row.resources) if (keys.has(resourceKey(held))) {
        conflicts.push({ issue: row.issue, generation: row.generation, resource: resourceKey(held) });
      }
    }
    if (conflicts.length) throw new AcceptanceMutationBlocked("resource-retained", conflicts);
  };
  try {
    assertUnreserved(resources);
    return await run(assertUnreserved);
  } finally {
    try { rmdirSync(lock); } catch { /* A stranded lock fails future operations closed. */ }
  }
}

/** Local advisory coordination only: every participant must use this same state directory. */
export function runScenarioOperation(
  operation: ScenarioOperation,
  rawContract: unknown,
  stateDirectory: string,
  options: { now?: () => Date; release?: ReleaseRecord } = {},
): ScenarioReport {
  const now = (options.now?.() ?? new Date()).toISOString();
  const parsed = acceptanceScenarioSchema.safeParse(rawContract);
  const report: ScenarioReport = { checkedAt: now, status: "BLOCKED", readiness: "NOT_VERIFIED", contractDigest: null };
  if (!["validate", "acquire", "check", "release"].includes(operation)) return { ...report, reason: "invalid-operation" };
  if (!parsed.success) return { ...report, reason: "invalid-contract" };
  const contract = parsed.data;
  const digest = scenarioDigest(contract);
  report.contractDigest = digest;
  report.reviewDue = new Date(contract.retention.reviewAt).getTime() <= new Date(now).getTime();
  if (operation === "validate") return { ...report, status: "VALID" };
  const release = operation === "release" ? releaseSchema.safeParse(options.release) : undefined;
  if (release && !release.success) return { ...report, reason: "release-evidence-required" };
  const stateDir = resolve(stateDirectory);
  const ledgerFile = join(stateDir, "ledger.json"), marker = join(stateDir, ".initialized"), lock = join(stateDir, ".lock");
  let locked = false;
  let temporary: string | undefined;
  try {
    // Only the explicit init command may establish empty state, never an acquire after state loss.
    if (!existsSync(stateDir)) {
      return { ...report, reason: operation === "acquire" ? "state-not-initialized" : "reservation-not-found" };
    }
    const dirStat = lstatSync(stateDir);
    if (!dirStat.isDirectory() || dirStat.isSymbolicLink() || typeof process.getuid !== "function"
        || dirStat.uid !== process.getuid() || (dirStat.mode & 0o077) !== 0) return { ...report, reason: "unsafe-state-directory" };
    try { mkdirSync(lock, { mode: 0o700 }); locked = true; }
    catch { return { ...report, reason: "state-locked" }; }
    let ledger: Ledger = { version: 1, reservations: [] };
    if (!pathPresent(marker) || !privateFile(marker, 100) || readFileSync(marker, "utf8") !== "acceptance-reservations-v1\n") {
      return { ...report, reason: "invalid-state-marker" };
    }
    if (pathPresent(ledgerFile)) {
      if (!privateFile(ledgerFile, 10 * 1024 * 1024)) return { ...report, reason: "unsafe-ledger-file" };
      if (!pathPresent(marker)) return { ...report, reason: "invalid-state-marker" };
      const content: unknown = JSON.parse(readFileSync(ledgerFile, "utf8"));
      const validated = ledgerSchema.safeParse(content);
      if (!validated.success) return { ...report, reason: "invalid-ledger" };
      ledger = validated.data;
    } else if (existsSync(marker)) return { ...report, reason: "ledger-missing-after-initialization" };
    else return { ...report, reason: "state-not-initialized" };
    const current = ledger.reservations.find(row => row.issue === contract.issue && row.generation === contract.generation);
    if (current && current.contractDigest !== report.contractDigest) return { ...report, reason: "generation-contract-drift" };
    if (current && (current.taskOwner !== contract.taskOwner || current.reviewAt !== contract.retention.reviewAt
        || JSON.stringify(current.resources) !== JSON.stringify(contract.resources))) {
      return { ...report, reason: "reservation-contract-mismatch" };
    }
    if (current?.state === "released") {
      // Repeating the same documented release is safe; a retired generation cannot be reacquired.
      if (operation === "release" && release?.success && current.release?.outcome === release.data.outcome
          && current.release.outcomeEvidence === release.data.outcomeEvidence && current.release.cleanupEvidence === release.data.cleanupEvidence) {
        return { ...report, status: "RELEASED" };
      }
      return { ...report, reason: "generation-released" };
    }
    if (!current && operation !== "acquire") return { ...report, reason: "reservation-not-found" };
    if (current && operation === "check") return { ...report, status: "RETAINED" };
    if (operation === "acquire") {
      const conflicts: NonNullable<ScenarioReport["conflicts"]> = [];
      for (const reservation of ledger.reservations.filter(row => row.state === "retained")) {
        if (reservation === current) continue;
        for (const wanted of contract.resources) {
          const held = reservation.resources.find(item => resourceKey(item) === resourceKey(wanted));
          if (held && (held.usage !== "read" || wanted.usage !== "read")) conflicts.push({ issue: reservation.issue, generation: reservation.generation, resource: resourceKey(wanted) });
        }
      }
      if (conflicts.length) return { ...report, reason: "resource-conflict", conflicts };
      try { archiveContract(stateDir, contract); }
      catch { return { ...report, reason: "contract-archive-unavailable" }; }
      if (current) return { ...report, status: "RESERVED" };
      ledger.reservations.push({ issue: contract.issue, generation: contract.generation, taskOwner: contract.taskOwner,
        contractDigest: digest, resources: contract.resources, acquiredAt: now, reviewAt: contract.retention.reviewAt, state: "retained" });
    } else if (current && release?.success) {
      current.state = "released";
      current.release = { ...release.data, releasedAt: now };
    }
    temporary = join(stateDir, `.ledger-${randomUUID()}.tmp`);
    writeFileSync(temporary, JSON.stringify(ledger, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    renameSync(temporary, ledgerFile);
    temporary = undefined;
    return { ...report, status: operation === "acquire" ? "RESERVED" : "RELEASED" };
  } catch {
    // Do not echo arbitrary file contents, credentials or filesystem exception messages.
    return { ...report, reason: "state-unreadable-or-unwritable" };
  } finally {
    if (temporary) { try { unlinkSync(temporary); } catch { /* Preserve the original sanitized error. */ } }
    if (locked) { try { rmdirSync(lock); } catch { /* Never take over or recursively delete a lock. */ } }
  }
}
