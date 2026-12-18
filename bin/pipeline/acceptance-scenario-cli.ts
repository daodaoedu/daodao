#!/usr/bin/env node
import { githubLookup, reconcile } from "./acceptance-recovery.js";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, isAbsolute, relative, resolve } from "node:path";
import { existingLedger, requirePrivateStateDirectory, initializeAcceptanceStateDirectory, runScenarioOperation, type ScenarioOperation } from "./acceptance-scenario.js";

const args = process.argv.slice(2);
const operation = args.shift();
if (operation === "reconcile") {
  if (args[0] !== "--state-dir" || !args[1]?.trim() || !(args.length === 2 || (args.length === 3 && args[2] === "--apply"))) {
    console.error("usage: acceptance-scenario-cli.ts reconcile --state-dir <dir> [--apply]");
    process.exit(2);
  }
  try {
    const rows = reconcile(resolve(args[1]), githubLookup, args.length === 3);
    console.log(JSON.stringify(rows, null, 2));
    process.exitCode = rows.some(row => !["not-completed", "released", "ready"].includes(row.status)) ? 1 : 0;
  } catch {
    console.error("acceptance-scenario: unsafe or invalid ledger");
    process.exitCode = 1;
  }
} else main();

function main() {
  if (operation === "init") {
    if (args.length !== 2 || args[0] !== "--state-dir" || !args[1].trim()) {
      console.error("usage: acceptance-scenario-cli.ts init --state-dir <shared-private-directory>");
      process.exit(2);
    }
    try {
      initializeAcceptanceStateDirectory(args[1]);
      console.log(JSON.stringify({ status: "INITIALIZED", readiness: "NOT_VERIFIED" }));
      process.exit(0);
    } catch {
      console.error("acceptance-scenario: BLOCKED (state cannot be initialized safely)");
      process.exit(1);
    }
  }
  const operations = ["validate", "acquire", "check", "release"];
  const flags = ["--contract", "--state-dir", "--outcome", "--outcome-evidence", "--cleanup-evidence"];
  const valid = operation && operations.includes(operation) && args.length % 2 === 0
    && args.every((arg, index) => index % 2 !== 0 || (flags.includes(arg) && args.filter(value => value === arg).length === 1));
  const value = (flag: string) => args[args.indexOf(flag) + 1];
  if (!valid || !args.includes("--contract") || (operation !== "validate" && !args.includes("--state-dir"))
      || (operation === "release" && ["--outcome", "--outcome-evidence", "--cleanup-evidence"].some(flag => !args.includes(flag)))
      || (operation !== "release" && args.some(arg => ["--outcome", "--outcome-evidence", "--cleanup-evidence"].includes(arg)))) {
    console.error("usage: acceptance-scenario-cli.ts validate|acquire|check|release --contract <file> [--state-dir <shared-private-directory>] [--outcome accepted|cancelled --outcome-evidence <ref> --cleanup-evidence <ref>]");
    process.exit(2);
  }
  try {
    const contractFile = realpathSync(value("--contract"));
    const state = args.includes("--state-dir") ? resolve(value("--state-dir")) : "";
    if (state) {
      let canonicalState = state;
      try { canonicalState = realpathSync(state); } catch { /* acquire may initialize an absent state dir. */ }
      const location = relative(canonicalState, contractFile);
      if (location === "" || (!location.startsWith("..") && !isAbsolute(location))) {
        console.error("acceptance-scenario: contract must be outside the state directory");
        process.exit(2);
      }
    }
    const contract: unknown = JSON.parse(readFileSync(contractFile, "utf8"));
    let report = runScenarioOperation(operation as ScenarioOperation, contract, state, operation === "release" ? {
      release: { outcome: value("--outcome") as "accepted" | "cancelled", outcomeEvidence: value("--outcome-evidence"), cleanupEvidence: value("--cleanup-evidence") },
    } : {});
    if (operation === "acquire" && report.reason === "resource-conflict" && report.conflicts?.length) {
      try {
        const conflicts = report.conflicts;
        requirePrivateStateDirectory(state);
        const ids = existingLedger(state).reservations.filter(row =>
          conflicts.some(c => c.issue === row.issue && c.generation === row.generation)
          && existsSync(join(state, "approved", row.contractDigest + ".json"))).map(row => row.contractDigest);
        if (ids.length) {
          const recovery = reconcile(state, githubLookup, true, new Set(ids));
          if (recovery.some(row => row.status === "released")) report = runScenarioOperation("acquire", contract, state);
          Object.assign(report, { recovery });
        }
      } catch {
        Object.assign(report, { recovery: [{ status: "recovery-unavailable" }] });
      }
    }
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.status === "BLOCKED" ? 1 : 0;
  } catch {
    console.error("acceptance-scenario: input-unreadable-json");
    process.exit(2);
  }
}
