import { afterEach, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initializeAcceptanceStateDirectory, runScenarioOperation } from "../acceptance-scenario.js";
import { reconcile } from "../acceptance-recovery.js";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })));
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "recovery-"));
  dirs.push(dir);
  initializeAcceptanceStateDirectory(dir);
  const contract = JSON.parse(readFileSync(new URL("../../../docs/testing/acceptance-scenarios/2026-11-07/480.json", import.meta.url), "utf8"));
  const report = runScenarioOperation("acquire", contract, dir);
  const key = report.contractDigest!;
  const dir2 = join(dir, "approved");
  mkdirSync(dir2, { mode: 0o700 });
  const comment = { created_at: new Date().toISOString(), html_url: contract.issue + "#issuecomment-123", body: "<!-- daodao:acceptance-report spec=6704012663 result=PASS -->\nverified", user: { login: "peggy1213-create" } };
  const issue = { html_url: contract.issue, state: "closed", state_reason: "completed", closed_at: new Date().toISOString() };
  const lookup = (path: string) => path.startsWith("comments/") ? comment : issue;
  const proof = JSON.stringify({ issue: contract.issue, generation: contract.generation, contractDigest: key,
    checkedAt: new Date().toISOString(), result: "pass", observations: ["No new records. Both accounts logged out."] });
  const approval = { issue: contract.issue, generation: contract.generation, contractDigest: key, approved: true,
    commentId: 123, author: "peggy1213-create", bodySha256: digest(comment.body), cleanupSha256: digest(proof) };
  const save = (name: string, data: string) => writeFileSync(join(dir2, key + name), data, { mode: 0o600 });
  const approve = () => { save(".json", JSON.stringify(approval)); save(".cleanup.json", proof); };
  return { dir, contract, lookup, comment, issue, approve, save, approval, key };
}
it("keeps closed and overdue claims without authorization, omitting actor details", () => {
  const p = setup();
  const rows = reconcile(p.dir, p.lookup, true);
  expect(rows[0].status).toBe("approval-missing");
  expect(JSON.stringify(rows)).not.toContain("@");
  expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
});
it("audits first and releases only the reviewed generation once", () => {
  const p = setup();
  const other = { ...p.contract, generation: "other" };
  runScenarioOperation("acquire", other, p.dir);
  p.approve();
  expect(reconcile(p.dir, p.lookup, false)[0].status).toBe("ready");
  expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
  expect(reconcile(p.dir, p.lookup, true).map(r => r.status)).toEqual(["released", "approval-missing"]);
  expect(reconcile(p.dir, p.lookup, true)).toHaveLength(1);
  expect(runScenarioOperation("check", other, p.dir).status).toBe("RETAINED");
});
it.each(["open", "partial", "edited", "wrong issue", "wrong author", "cleanup drift", "wrong digest", "locked", "missing contract", "offline"])("retains when %s", fault => {
  const p = setup();
  if (fault === "open") p.issue.state = "open";
  if (fault === "partial") { p.comment.body = "<!-- daodao:acceptance-report spec=6704012663 result=PARTIAL -->"; p.approval.bodySha256 = digest(p.comment.body); }
  if (fault === "edited") p.comment.body += " changed";
  if (fault === "wrong issue") p.comment.html_url = p.comment.html_url.replace("/480#", "/1#");
  if (fault === "wrong author") p.comment.user.login = "other";
  if (fault === "wrong digest") p.approval.contractDigest = "0".repeat(64);
  p.approve();
  if (fault === "cleanup drift") p.save(".cleanup.json", "{}");
  if (fault === "locked") mkdirSync(join(p.dir, ".lock"));
  if (fault === "missing contract") rmSync(join(p.dir, "contracts", p.key + ".json"));
  const rows = reconcile(p.dir, fault === "offline" ? () => { throw Error("offline"); } : p.lookup, true);
  expect(rows[0].status).not.toBe("released");
  if (fault === "locked") rmSync(join(p.dir, ".lock"), { recursive: true });
  expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
});
it("automatically retries a conflict only after explicit approval and an exact GitHub readback", () => {
  const p = setup();
  const tools = mkdtempSync(join(tmpdir(), "recovery-cli-"));
  dirs.push(tools);
  const contract = join(tools, "new.json");
  writeFileSync(contract, JSON.stringify({ ...p.contract, generation: "next",
    resources: p.contract.resources.map((r: object) => ({ ...r, usage: "write" })) }));
  const cli = fileURLToPath(new URL("../acceptance-scenario-cli.ts", import.meta.url));
  const run = () => spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), cli, "acquire",
    "--contract", contract, "--state-dir", p.dir], { encoding: "utf8", env: { ...process.env, PATH: tools } });
  writeFileSync(join(tools, "gh"), `#!/bin/sh
case "$4" in
  repos/daodaoedu/daodao/issues/480) echo '${JSON.stringify(p.issue)}' ;;
  repos/daodaoedu/daodao/issues/comments/123) printf '%s\\n' '${JSON.stringify(p.comment)}' ;;
  *) exit 2 ;;
esac
`, { mode: 0o700 });
  expect(JSON.parse(run().stdout).reason).toBe("resource-conflict");
  p.approve();
  const result = run();
  expect(JSON.parse(result.stdout)).toMatchObject({ status: "RESERVED", recovery: [{ status: "released" }] });
  expect(result.status).toBe(0);
  expect(runScenarioOperation("check", p.contract, p.dir).reason).toBe("generation-released");
});
it("rejects cleanup from before the latest closure, including after a reopen", () => {
  const p = setup();
  p.approve();
  return new Promise<void>(resolve => setTimeout(resolve, 10)).then(() => {
    p.issue.closed_at = new Date().toISOString();
    expect(reconcile(p.dir, p.lookup, true)[0].status).toBe("cleanup-invalid");
    expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
  });
});
it("rejects ledger metadata that does not match the archived generation even in preview", () => {
  const p = setup();
  p.approve();
  const file = join(p.dir, "ledger.json");
  const ledger = JSON.parse(readFileSync(file, "utf8"));
  ledger.reservations[0].taskOwner = "other-task";
  writeFileSync(file, JSON.stringify(ledger));
  expect(reconcile(p.dir, p.lookup, false)[0].status).toBe("contract-invalid");
});
it("does not accept a matching approval from someone other than the designated PM", () => {
  const p = setup();
  p.comment.user.login = p.approval.author = "other";
  p.approve();
  expect(reconcile(p.dir, p.lookup, true)[0].status).toBe("report-unverified");
});
it("keeps twelve other generations blocking the same account after one of thirteen is approved", () => {
  const p = setup();
  for (let i = 1; i < 13; i++) {
    const held = { ...p.contract, generation: "retained-" + i };
    expect(runScenarioOperation("acquire", held, p.dir).status).toBe("RESERVED");
  }
  const next = { ...p.contract, generation: "writer", resources: [{ ...p.contract.resources[0], usage: "write" }] };
  expect(runScenarioOperation("acquire", next, p.dir).conflicts).toHaveLength(13);
  p.approve();
  const result = reconcile(p.dir, p.lookup, true);
  expect(result.filter(row => row.status === "released")).toHaveLength(1);
  expect(runScenarioOperation("acquire", next, p.dir).conflicts).toHaveLength(12);
});
it("rejects an approved cleanup with an unparseable UTC offset", () => {
  const p = setup();
  p.approve();
  const raw = readFileSync(join(p.dir, "approved", p.key + ".cleanup.json"), "utf8");
  const invalid = JSON.stringify({ ...JSON.parse(raw), checkedAt: "2025-11-06T00:00:00+29:99" });
  p.save(".cleanup.json", invalid);
  p.save(".json", JSON.stringify({ ...p.approval, cleanupSha256: digest(invalid) }));
  expect(reconcile(p.dir, p.lookup, true)[0].status).toBe("cleanup-invalid");
  expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
});
it("rejects a second conflicting report marker even without spaces", () => {
  const p = setup();
  p.comment.body += "\n<!--daodao:acceptance-report spec=6704012663 result=BLOCKED-->";
  p.approval.bodySha256 = digest(p.comment.body);
  p.approve();
  expect(reconcile(p.dir, p.lookup, true)[0].status).toBe("report-unverified");
  expect(runScenarioOperation("check", p.contract, p.dir).status).toBe("RETAINED");
});
