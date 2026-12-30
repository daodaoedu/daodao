import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BOARD } from "../types.js";

// Run the real CLI against a local gh double. Record every write, including unexpected ones.
function run(initial: "absent" | "uncategorized" | "classified", ...args: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "board-category-"));
  try {
    const writes = join(dir, "writes");
    writeFileSync(writes, "");
    writeFileSync(join(dir, "gh"), `#!/bin/sh
if [ "$1 $2" = "api graphql" ]; then
  if [ -s "$WRITES" ]; then echo "$AFTER"; else echo "$BEFORE"; fi
  exit 0
fi
echo "$*" >> "$WRITES"
case "$1 $2" in
  "project item-add") echo '{"id":"item"}' ;;
  "project item-edit") ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });
    const response = (status: string, category: string | null, absent = false) => {
      const nodes = absent ? [] : [{
        id: "item", project: { id: BOARD.projectId, number: BOARD.projectNumber },
        fieldValueByName: { name: status }, category: category && { name: category },
      }];
      return JSON.stringify({ data: { repository: { issue: { title: "Task", state: "OPEN", labels: { nodes: [] }, projectItems: { nodes } } } } });
    };
    const result = spawnSync(process.execPath, [
      "--import", "tsx", fileURLToPath(new URL("../board.ts", import.meta.url)), "set", "42", ...args,
    ], {
      encoding: "utf8",
      env: {
        ...process.env, PATH: dir, WRITES: writes,
        BEFORE: response("Todo", initial === "classified" ? "產品功能" : null, initial === "absent"),
        AFTER: response(args[0] === "done" ? "Done" : "Review",
          args.includes("--category") ? "產品 Bug" : initial === "classified" ? "產品功能" : null),
      },
    });
    return { ...result, writes: readFileSync(writes, "utf8").split("\n").filter(Boolean) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("board set 類別", () => {
  it.each(["absent", "uncategorized"] as const)("拒絕漏填類別且不產生副作用 (%s)", (initial) => {
    const result = run(initial, "review", "--add-label", "bug");
    expect(result.writes).toEqual([]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("--category");
  });

  it("新增先填類別再移卡", () => {
    const result = run("absent", "review", "--category", "bug");
    expect(result.status, result.stderr).toBe(0);
    expect(result.writes).toEqual([
      expect.stringContaining("project item-add"),
      expect.stringContaining(BOARD.categoryOptions["產品 Bug"]),
      expect.stringContaining(BOARD.statusOptions.Review),
    ]);
  });

  it.each([["classified", "review", BOARD.statusOptions.Review], ["uncategorized", "done", BOARD.statusOptions.Done]] as const)(
    "已分類移卡與舊卡結案皆不改類別 (%s → %s)", (initial, status, option) => {
      const result = run(initial, status);
      expect(result.status, result.stderr).toBe(0);
      expect(result.writes).toEqual([expect.stringContaining(option)]);
    },
  );
});

describe("board audit recurring Auto-add", () => {
  it.each([
    ["default", [], false, true],
    ["preview", ["--fill-recurring", "--dry-run"], false, true],
    ["apply", ["--fill-recurring"], true, false],
    ["failed", ["--fill-recurring"], true, true],
    ["human", ["--fill-recurring"], false, false],
    ["renamed", ["--fill-recurring"], false, true],
    ["unlabeled", ["--fill-recurring"], false, true],
    ["done", ["--fill-recurring"], false, false],
    ["closed", ["--fill-recurring"], false, false],
    ["same-number", ["--fill-recurring"], true, false],
    ["foreign", ["--fill-recurring"], false, false],
  ] as const)("%s protects manual edits and reports remaining gaps", (mode, flags, writes, missing) => {
    const dir = mkdtempSync(join(tmpdir(), "board-audit-"));
    try {
      const log = join(dir, "writes");
      writeFileSync(log, "");
      writeFileSync(join(dir, "gh"), `#!/bin/sh
case "$*" in
  *"organization(login:"*) echo "$LIST" ;;
  *"timelineItems"*) echo "$LINKS" ;;
  *"projectItems"*)
    if [ "$MODE" = human ] || [ -s "$LOG" ]; then echo "$FILLED"; else echo "$EMPTY"; fi ;;
  "project item-edit"*) echo "$*" >> "$LOG"; [ "$MODE" != failed ] ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });
      const item = { id: "item", project: { id: BOARD.projectId, number: BOARD.projectNumber }, fieldValueByName: { name: "Todo" },
        category: null, content: { number: 42, title: "[Review 彙整] 2026-12-20 Code Review 報告", repository: { nameWithOwner: mode === "foreign" ? "other/daodao" : "daodaoedu/daodao" } } };
      const data = (data: unknown) => JSON.stringify({ data });
      const lookup = (category: { name: string } | null) =>
        data({ repository: { issue: {
          title: mode === "renamed" ? "manual task" : item.content.title,
          state: mode === "closed" || mode === "done" ? "CLOSED" : "OPEN",
          labels: mode === "unlabeled" ? { nodes: [] } : { nodes: [{ name: "code-review" }] },
          projectItems: { nodes: [
            ...(mode === "same-number" ? [{ ...item, id: "other", project: { id: "other", number: 10 }, category: { name: "工程流程" } }] : []),
            { ...item, category, fieldValueByName: { name: mode === "done" ? "Done" : "Todo" } },
          ] },
        } } });
      const empty = { nodes: [] };
      const result = spawnSync(process.execPath, [
        "--import", "tsx", fileURLToPath(new URL("../board.ts", import.meta.url)), "audit", "--json", ...flags,
      ], { encoding: "utf8", env: {
        ...process.env, PATH: dir, MODE: mode, LOG: log,
        LIST: data({ organization: { projectV2: { items: { nodes: [item], pageInfo: { hasNextPage: false } } } } }),
        LINKS: data({ repository: { i42: { number: 42, state: "OPEN", labels: { nodes: [{ name: "code-review" }] },
          assignees: empty, timelineItems: empty, labelEvents: empty,
          subIssues: { nodes: [], totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null } } } } }),
        EMPTY: lookup(null), FILLED: lookup({ name: mode === "human" ? "工程流程" : "清單／報告" }),
      } });
      expect(result.status, result.stderr).toBe(0);
      if (mode === "done") expect(JSON.parse(result.stdout).findings).toEqual([]);
      expect(JSON.parse(result.stdout).findings.some((f: {problem: string}) => f.problem === "沒有類別")).toBe(missing);
      expect(readFileSync(log, "utf8").split("\n").filter(Boolean)).toEqual(
        writes ? [expect.stringContaining(BOARD.categoryOptions["清單／報告"])] : []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
