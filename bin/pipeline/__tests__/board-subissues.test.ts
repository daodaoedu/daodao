import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getCentralIssueLinks } from "../gh.js";

afterEach(() => vi.unstubAllEnvs());

function readChildren(states: string[], total = states.length) {
  const dir = mkdtempSync(join(tmpdir(), "board-children-"));
  try {
    writeFileSync(join(dir, "gh"), `#!/usr/bin/env node
const query = process.argv.at(-1);
const all = ${JSON.stringify(states)}.map((state,i)=>({
  state, number:i+1, repository:{name:i===100?"daodao-server":"daodao"}
}));
const start = query.includes('"next"') ? 100 : 0;
const nodes = all.slice(start,start+100);
const issue = {number:145,state:"OPEN",labels:{nodes:[]},assignees:{nodes:[]},
  subIssuesSummary:{total:2,completed:2},timelineItems:{nodes:[]},labelEvents:{nodes:[]},
  subIssues:{totalCount:${total},nodes,pageInfo:{hasNextPage:start+100<all.length,endCursor:"next"}}};
console.log(JSON.stringify({data:{repository:{i145:issue}}}));
`, { mode: 0o755 });
    vi.stubEnv("PATH", dir + ":" + process.env.PATH);
    return getCentralIssueLinks([145]).get(145)!;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("keeps #145 in progress when the summary omits an open child", () => {
  expect(readChildren(["CLOSED", "CLOSED", "OPEN"]).subIssues).toEqual({ total: 3, completed: 2 });
});
it("counts completed children even when the summary is stale", () => {
  expect(readChildren(["CLOSED"]).subIssues).toEqual({ total: 1, completed: 1 });
});
it("includes the open foreign child on the next page", () => {
  const issue = readChildren([...Array(100).fill("CLOSED"), "OPEN"]);
  expect(issue.subIssues).toEqual({ total: 101, completed: 100 });
  expect(issue.foreignSubIssues).toEqual(["daodao-server#101"]);
});
it("does not certify completion with a missing child", () => {
  expect(() => readChildren(["CLOSED"], 2)).toThrow(/#145/);
});
it("ignores stale totals when there are no longer any children", () => {
  expect(readChildren([]).subIssues).toEqual({ total: 0, completed: 0 });
});
it("fails closed when a child state is missing", () => {
  expect(() => readChildren(["CLOSED", ""])).toThrow(/#145/);
});
