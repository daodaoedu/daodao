import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { getCentralIssueLinks } from "../gh.js";

afterEach(() => vi.unstubAllEnvs());

it("keeps references at the end of large PR bodies for every issue", () => {
  const dir = mkdtempSync(join(tmpdir(), "board-volume-"));
  try {
    // Exercise the real child-process output boundary without contacting GitHub.
    writeFileSync(join(dir, "gh"), `#!/usr/bin/env node
const query = process.argv.at(-1);
const repository = {};
for (const [, id] of query.matchAll(/i(\\d+): issue/g)) {
  const number = Number(id);
  const source = { __typename: "PullRequest", number, state: "OPEN", repository: { name: "daodao" },
    body: "x".repeat(60000) + "\\nRefs daodao#" + number };
  repository["i" + id] = { number, state: "OPEN", labels: { nodes: [] }, assignees: { nodes: [] },
    subIssues: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] }, labelEvents: { nodes: [] },
    timelineItems: { nodes: Array(4).fill({ source }) } };
}
process.stdout.write(JSON.stringify({ data: { repository } }));
`, { mode: 0o755 });
    vi.stubEnv("PATH", dir + ":" + process.env.PATH);
    const ids = Array.from({ length: 50 }, (_, i) => i + 1);
    const links = getCentralIssueLinks(ids);
    expect(ids.map(id => links.get(id)?.prs[0]?.targets)).toEqual(ids.map(id => [id]));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
