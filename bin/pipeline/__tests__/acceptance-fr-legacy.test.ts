import { describe, expect, it } from "vitest";
import { lintAcceptanceCoverage } from "../acceptance-coverage.js";
import { contractDigest as digest, normalizedFrdText, parseFrContract, passedOriginalRows } from "../acceptance-fr-contract.js";

const url = "https://docs.google.com/document/d/example";
const issue = `## 驗收條件
完整驗收沿用 FRD v0.2 的 FR-01～FR-03、TP-01～TP-02，包括已確認的 Q-01、Q-02。

| 需求 | 驗收條件 |
| --- | --- |
| FR-01～FR-02｜入口 | 可切換 |
| FR-03｜編輯 | 顯示發佈狀態 |

## 參考資料
- 已確認的需求與測試情境。[FRD v0.2](${url}/edit)`;
const body = `FRD-EXAMPLE　v0.2 草稿
3. Functional Requirements 功能需求
FR-01 登入
顯示總覽
FR-02 切換
顯示入口
FR-03 編輯
顯示狀態
4. Test Points 測試重點
| 情境 ID | 對應需求 | 前提與操作 | 預期結果 |
| --- | --- | --- | --- |
| TP-01 | FR-01、FR-02 | 登入並切換 | 顯示入口 |
| TP-02 | FR-03 | 進入編輯器 | 已發佈 |
已確認決策與變更
Q-01（已確認）入口
Q-02（已確認）狀態`;
const parse = (text = issue, content = body) => parseFrContract(text, {
  schemaVersion: 1, kind: "reviewed-frd-snapshot", url, body: content, tabId: "t", revisionId: "r",
  nativeBodySha256: "a".repeat(64), normalizedTextSha256: "b".repeat(64),
});
describe("confirmed two-digit FRD tables", () => {
  it("preserves exact original IDs and mappings", () => {
    const result = parse();
    expect(result.required).toEqual(["FR-01", "FR-02", "FR-03"]);
    expect([...result.testPoints]).toEqual([["TP-01", ["FR-01", "FR-02"]], ["TP-02", ["FR-03"]]]);
    expect(result.engineeringOnly.size).toBe(0);
  });
  it.each([
    ["FR-03｜", "FR-02｜"], ["FR-01～FR-02｜", "FR-01｜"], ["FR-03｜", "FR-003｜"],
    ["完整驗收", "部分驗收"], ["可切換", "Required=no"], [url, url + "2"], ["[FRD v0.2]", "[FRD v0.3]"],
    ["## 參考資料", "| AC ID | Required |\n## 參考資料"],
  ])("rejects altered issue %s", (a, b) => expect(() => parse(issue.replace(a, b))).toThrow());
  it.each([
    ["TP-02", "TP-01"], ["TP-02", "TP-002"], ["FR-03 |", "FR-04 |"], ["FR-01、FR-02", "FR-01"],
    ["進入編輯器", ""], ["FR-03 編輯", "FR-02 編輯"], ["v0.2", "v0.3"], ["Q-02", "Q-03"],
    ["Q-01（已確認）入口", "Q-01（已確認）"], ["Q-02（已確認）狀態", "Q-02（已確認）狀態\nQ-02（未確認）狀態"],
  ])("rejects incomplete or conflicting source %s", (a, b) => expect(() => parse(issue, body.replace(a, b))).toThrow());
  it("requires matching widths throughout a result table", () => {
    const table = "| TP ID | 結果 |\n|---|---|\n| TP-01、TP-02 | PASS |";
    expect(passedOriginalRows(table, "TP-02", "TP")).toBe(true);
    expect(passedOriginalRows(table + "\n| TP-002 | PASS |", "TP-02", "TP")).toBe(false);
  });
});

it("keeps original mappings and remote authorization mandatory for a full handoff", () => {
  const identity = { url, tabId: "t", revisionId: "r", nativeBodySha256: "a".repeat(64),
    normalizedTextSha256: digest(normalizedFrdText(body)) };
  const source = { url: "https://github.com/daodaoedu/daodao/issues/123", body: issue,
    frd: { schemaVersion: 1 as const, kind: "reviewed-frd-snapshot" as const, ...identity, body } };
  const lines = ["1. TP-01 FR-01 FR-02 登入並切換", "2. TP-02 FR-03 進入編輯器"];
  const draft = ["<!-- daodao:acceptance-request -->", "## 驗收步驟", ...lines].join("\n");
  const pm = (number: number) => ({ kind: "pm-steps", steps: [{number, sha256: digest(lines[number - 1])}] });
  const ledger = {
    schemaVersion: 2, contractKind: "frd-fr-tp", issue: source.url, source_sha256: digest(issue),
    draft_sha256: digest(draft), frd: { ...identity, sha256: digest(body) }, scope: "full",
    dispositions: ["FR-01", "FR-02", "FR-03"].map(requirementId => ({ requirementId, ...pm(requirementId === "FR-03" ? 2 : 1) })),
    testPoints: [
      {testPointId: "TP-01", requirementIds: ["FR-01", "FR-02"], ...pm(1)},
      {testPointId: "TP-02", requirementIds: ["FR-03"], ...pm(2)},
    ],
  };
  const check = () => lintAcceptanceCoverage(source, draft, ledger);
  expect(check()).toMatchObject({fullCoverage: false, findings: [expect.stringContaining("attestation")]});
  ledger.testPoints[1].requirementIds = ["FR-01"];
  expect(check().findings).toContain("TP-02 mapping differs from original FRD");
});
