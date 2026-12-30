/**
 * Thin gh CLI wrappers for the Planning board CLI. All I/O lives here.
 */
import { execSync, execFileSync } from "child_process";
import { prTargets } from "./lib.js";
import { BOARD, CENTRAL_REPO, OWNER, type BoardCategory, type BoardStatus } from "./types.js";

function sh(cmd: string): string {
  return execSync(cmd, { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

// ── Board ──────────────────────────────────────────────────────────────

export interface BoardItem {
  itemId: string;
  status: string | null;
  /** When the Status field was last set (ISO), null if never. */
  statusUpdatedAt: string | null;
  /** 類別 field value, null when empty. */
  category: string | null;
  issueNumber: number | null;
  repository: string | null;
  title: string;
}

export function setBoardCategory(itemId: string, category: BoardCategory): void {
  sh(
    `gh project item-edit --project-id ${BOARD.projectId} --id ${itemId} ` +
      `--field-id ${BOARD.categoryFieldId} --single-select-option-id ${BOARD.categoryOptions[category]}`
  );
}

export function setBoardStatus(itemId: string, statusName: BoardStatus): void {
  if (!BOARD.statusOptions[statusName]) {
    throw new Error(
      `Status「${statusName}」還沒有 option id：先到 board 設定頁新增選項，再填進 bin/pipeline/types.ts`
    );
  }
  sh(
    `gh project item-edit --project-id ${BOARD.projectId} --id ${itemId} ` +
      `--field-id ${BOARD.statusFieldId} --single-select-option-id ${BOARD.statusOptions[statusName]}`
  );
}

/**
 * Lightweight board listing (id, Status, issue number/repo/title only).
 * `gh project item-list` pulls every field for every item and trips the
 * Projects rate limit after a handful of calls; this query is ~1/50 the cost.
 */
export function listBoardItemsLite(): BoardItem[] {
  const items: BoardItem[] = [];
  let after: string | null = null;
  do {
    const query = `query { organization(login: "${OWNER}") { projectV2(number: ${BOARD.projectNumber}) {
      items(first: 100${after ? `, after: "${after}"` : ""}) {
        pageInfo { hasNextPage endCursor }
        nodes { id
          fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name updatedAt } }
          category: fieldValueByName(name: "類別") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
          content { ... on Issue { number title repository { nameWithOwner } } } } } } } }`;
    const out = sh(`gh api graphql -f query='${query}'`);
    const page = (
      JSON.parse(out) as {
        data: { organization: { projectV2: { items: {
          pageInfo: { hasNextPage: boolean; endCursor: string };
          nodes: Array<{ id: string; fieldValueByName: { name?: string; updatedAt?: string } | null;
            category: { name?: string } | null;
            content: { number?: number; title?: string; repository?: { nameWithOwner: string } } | null }>;
        } } } };
      }
    ).data.organization.projectV2.items;
    for (const n of page.nodes) {
      items.push({
        itemId: n.id,
        status: n.fieldValueByName?.name ?? null,
        statusUpdatedAt: n.fieldValueByName?.updatedAt ?? null,
        category: n.category?.name ?? null,
        issueNumber: n.content?.number ?? null,
        repository: n.content?.repository?.nameWithOwner ?? null,
        title: n.content?.title ?? "",
      });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}

/**
 * Locate a central issue's item on the board with one small GraphQL call
 * (item-list over the whole board is ~50× the rate-limit cost).
 */
export function findBoardItemForIssue(
  issueNumber: number
) {
  const query = `query { repository(owner: "${OWNER}", name: "${CENTRAL_REPO}") {
    issue(number: ${issueNumber}) { url title state labels(first: 30) { nodes { name } } projectItems(first: 100) { nodes {
      id project { id }
      fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name updatedAt } }
      category: fieldValueByName(name: "類別") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
    } } } } }`;
  const out = sh(`gh api graphql -f query='${query}'`);
  const issue = (
    JSON.parse(out) as {
      data: {
        repository: {
          issue: {
            url: string;
            title: string;
            state: "OPEN" | "CLOSED";
            labels: { nodes: Array<{ name: string }> };
            projectItems: {
              nodes: Array<{
                id: string;
                project: { id: string };
                fieldValueByName: { name?: string; updatedAt?: string } | null;
                category: { name?: string } | null;
              }>;
            };
          } | null;
        };
      };
    }
  ).data.repository.issue;
  if (!issue) return null;
  const item = issue.projectItems.nodes.find((n) => n.project?.id === BOARD.projectId);
  return item
    ? { itemId: item.id, status: item.fieldValueByName?.name ?? null, category: item.category?.name ?? null, url: issue.url,
        statusUpdatedAt: item.fieldValueByName?.updatedAt ?? null,
        title: issue.title, issueState: issue.state, labels: issue.labels.nodes.map(l => l.name) }
    : null;
}

/** Add a central issue to the board; returns the new item id. */
export function addBoardItem(issueUrl: string): string {
  const out = sh(
    `gh project item-add ${BOARD.projectNumber} --owner ${OWNER} --url ${issueUrl} --format json`
  );
  return (JSON.parse(out) as { id: string }).id;
}

export function removeBoardItem(itemId: string): void {
  sh(`gh project item-delete ${BOARD.projectNumber} --owner ${OWNER} --id ${itemId}`);
}

export function editIssueLabels(
  repo: string,
  num: number,
  add: string[],
  remove: string[]
): void {
  if (add.length === 0 && remove.length === 0) return;
  const flags = [
    ...add.map((l) => `--add-label "${l}"`),
    ...remove.map((l) => `--remove-label "${l}"`),
  ].join(" ");
  sh(`gh issue edit ${num} --repo ${OWNER}/${repo} ${flags}`);
}

/** Add assignees to an issue (existing assignees are kept). */
export function addIssueAssignees(repo: string, num: number, logins: string[]): void {
  if (logins.length === 0) return;
  sh(`gh issue edit ${num} --repo ${OWNER}/${repo} ${logins.map((l) => `--add-assignee "${l}"`).join(" ")}`);
}

export function getIssueAssignees(repo: string, num: number): string[] {
  const out = sh(`gh issue view ${num} --repo ${OWNER}/${repo} --json assignees --jq '[.assignees[].login]'`);
  return JSON.parse(out) as string[];
}

export interface IssueLinks {
  number: number;
  state: "OPEN" | "CLOSED";
  updatedAt: string;
  labels: string[];
  assignees: string[];
  subIssues: { total: number; completed: number };
  parent: number | null;
  foreignSubIssues: string[];
  prs: Array<{ ref: string; state: "open" | "merged" | "closed"; linked: boolean; targets: number[] }>;
  labelAddedAt: Record<string, string>;
}

// PR bodies and comment history can exceed the default 1 MiB child-process buffer.
// Only retry read-only queries. Never truncate a body: its last line may link the card.
function readIssues(fields: string[]): unknown[] {
  const query = `query { repository(owner: "${OWNER}", name: "${CENTRAL_REPO}") { ${fields.join("\n")} } }`;
  try {
    const out = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`], {
      encoding: "utf-8",
      maxBuffer: 8 << 20,
    });
    return Object.values(JSON.parse(out).data.repository);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOBUFS" || fields.length < 2) throw error;
    const mid = Math.floor(fields.length / 2);
    return [...readIssues(fields.slice(0, mid)), ...readIssues(fields.slice(mid))];
  }
}

type ChildPage = {
  totalCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: Array<{ number: number; state: "OPEN" | "CLOSED"; repository: { name: string } }>;
};

function childFields(cursor?: string): string {
  const after = cursor ? ", after: " + JSON.stringify(cursor) : "";
  return `subIssues(first: 100${after}) {
    totalCount pageInfo { hasNextPage endCursor }
    nodes { number state repository { name } }
  }`;
}

// GitHub can return an outdated subIssuesSummary even alongside the current children (#145).
function readChildren(number: number, first: ChildPage) {
  const children: ChildPage["nodes"] = [];
  const seen = new Set<string>();
  const invalid = () => new Error(`#${number} 子卡清單不完整或查詢期間發生變動，請重跑稽核`);
  let page = first;
  for (;;) {
    if (page.totalCount !== first.totalCount) throw invalid();
    for (const child of page.nodes) {
      if (!child || !["OPEN", "CLOSED"].includes(child.state)) throw invalid();
      const key = `${child.repository.name}#${child.number}`;
      if (seen.has(key)) throw invalid();
      seen.add(key);
      children.push(child);
    }
    if (!page.pageInfo.hasNextPage) break;
    const cursor = page.pageInfo.endCursor;
    if (!cursor || !page.nodes.length || children.length >= first.totalCount) throw invalid();
    const [next] = readIssues([`i${number}: issue(number: ${number}) { ${childFields(cursor)} }`]);
    const node = next as { subIssues?: ChildPage } | null;
    if (!node?.subIssues) throw invalid();
    page = node.subIssues;
  }
  if (children.length !== first.totalCount) throw invalid();
  return children;
}

/** Up to 50 issues per request: state, labels, and cross-referenced PRs. */
export function getCentralIssueLinks(numbers: number[]): Map<number, IssueLinks> {
  const result = new Map<number, IssueLinks>();
  for (let i = 0; i < numbers.length; i += 50) {
    const chunk = numbers.slice(i, i + 50);
    const fields = chunk
      .map(
        (n) => `i${n}: issue(number: ${n}) { number state updatedAt
          labels(first: 30) { nodes { name } }
          assignees(first: 10) { nodes { login } }
          parent { number }
          ${childFields()}
          labelEvents: timelineItems(last: 20, itemTypes: [LABELED_EVENT]) { nodes {
            ... on LabeledEvent { createdAt label { name } }
          } }
          timelineItems(last: 40, itemTypes: [CROSS_REFERENCED_EVENT, CONNECTED_EVENT]) { nodes {
            ... on CrossReferencedEvent { source { __typename ... on PullRequest { number state merged title body repository { name } } } }
            ... on ConnectedEvent { subject { __typename ... on PullRequest { number state merged title body repository { name } } } }
          } } }`
      );
    for (const raw of readIssues(fields)) {
      const node = raw as {
        number: number;
        state: "OPEN" | "CLOSED";
        updatedAt: string;
        labels: { nodes: Array<{ name: string }> };
        assignees: { nodes: Array<{ login: string }> };
        parent: { number: number } | null;
        subIssues: ChildPage;
        timelineItems: { nodes: Array<{ source?: PRNode; subject?: PRNode }> };
        labelEvents: { nodes: Array<{ createdAt?: string; label?: { name: string } }> };
      };
      if (!node) continue;
      const prs = new Map<string, { state: "open" | "merged" | "closed"; linked: boolean; targets: number[] }>();
      for (const t of node.timelineItems.nodes) {
        // ConnectedEvent = a real GitHub link (closing keyword / Development panel);
        // CrossReferencedEvent = only a mention in some body.
        const linked = t.subject !== undefined;
        const pr = t.subject ?? t.source;
        if (!pr || pr.__typename !== "PullRequest") continue;
        const ref = `${pr.repository.name}#${pr.number}`;
        const state = pr.merged ? "merged" : pr.state === "OPEN" ? "open" : "closed";
        prs.set(ref, {
          state,
          linked: linked || (prs.get(ref)?.linked ?? false),
          targets: prTargets(pr.title ?? "", pr.body ?? ""),
        });
      }
      const labelAddedAt: Record<string, string> = {};
      for (const e of node.labelEvents.nodes) {
        if (e.label && e.createdAt) labelAddedAt[e.label.name] = e.createdAt; // oldest → newest
      }
      const children = readChildren(node.number, node.subIssues);
      result.set(node.number, {
        number: node.number,
        state: node.state,
        updatedAt: node.updatedAt,
        labels: node.labels.nodes.map((l) => l.name),
        assignees: node.assignees.nodes.map((a) => a.login),
        subIssues: { total: children.length, completed: children.filter(child => child.state === "CLOSED").length },
        parent: node.parent?.number ?? null,
        foreignSubIssues: children
          .filter((s) => s.repository.name !== CENTRAL_REPO)
          .map((s) => `${s.repository.name}#${s.number}`),
        prs: Array.from(prs, ([ref, v]) => ({ ref, ...v })),
        labelAddedAt,
      });
    }
  }
  return result;
}

/**
 * Recent comments of a few central issues (Need Fix cards only — bodies are heavy, so this
 * stays out of the 50-issue link query). One round-trip per 20 issues.
 */
export function getIssueComments(
  numbers: number[],
  last = 15,
  complete = false
): Map<number, Array<{ createdAt: string; body: string; url: string; author?: string }>> {
  const result = new Map<number, Array<{ createdAt: string; body: string; url: string; author?: string }>>();
  for (let i = 0; i < numbers.length; i += 20) {
    const fields = numbers
      .slice(i, i + 20)
      .map((n) => `i${n}: issue(number: ${n}) { number comments(last: ${last}) { pageInfo { hasPreviousPage startCursor } nodes { createdAt body url author { login } } } }`);
    for (const raw of readIssues(fields)) {
      const node = raw as {
        number: number;
        comments: { pageInfo: { hasPreviousPage: boolean; startCursor: string | null }; nodes: Array<{ createdAt: string; body: string; url: string; author: { login: string } | null }> };
      } | null;
      if (node) {
        const comments = [...node.comments.nodes];
        let page = node.comments.pageInfo;
        while (complete && page.hasPreviousPage) {
          if (!page.startCursor) throw new Error("Comment pagination missing cursor");
          const cursor = JSON.stringify(page.startCursor);
          const [previous] = readIssues([
            `issue(number: ${node.number}) { comments(last: 100, before: ${cursor}) { pageInfo { hasPreviousPage startCursor } nodes { createdAt body url author { login } } } }`,
          ]);
          const older = (previous as { comments: typeof node.comments }).comments;
          if (older.pageInfo.hasPreviousPage && older.pageInfo.startCursor === page.startCursor) throw new Error("Comment pagination did not advance");
          comments.unshift(...older.nodes);
          page = older.pageInfo;
        }
        result.set(node.number, comments.map((c) => ({ createdAt: c.createdAt, body: c.body, url: c.url, author: c.author?.login })));
      }
    }
  }
  return result;
}

interface PRNode {
  __typename: string;
  number: number;
  state: "OPEN" | "CLOSED" | "MERGED";
  merged: boolean;
  title?: string;
  body?: string;
  repository: { name: string };
}
