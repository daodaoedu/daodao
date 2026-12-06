import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { acceptanceDigest } from "../acceptance-coverage.js";
import { blindReplayBrief, lintBlindReplay } from "../acceptance-blind-replay.js";

const fixture = (name: string) => readFileSync(resolve("bin/pipeline/__tests__/fixtures/acceptance", name), "utf8");
// 真實交接原文：#567（2026-11-25）與 #575（2026-12-02），PM 後來都判 BLOCKED。
const handoff567 = fixture("567-handoff.md");
const handoff575 = fixture("575-handoff.md");

type Step = { number: number; outcome: string; observed: string; expected_states?: { name: string; expected: string; count: number }[]; blocker?: { kind: string; needed: string } };
const result = (draft: string, numbers: number[], overrides: Record<number, Partial<Step>> = {}) => ({
  schemaVersion: 1,
  kind: "blind-replay",
  draft_sha256: acceptanceDigest(draft),
  inputs: ["brief.md"],
  started_at: "2026-12-06T02:00:00+08:00",
  finished_at: "2026-12-06T02:20:00+08:00",
  steps: numbers.map(number => ({ number, outcome: "done", observed: "照步驟操作，畫面與預期相同", ...overrides[number] })),
});
const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const seven = [1, 2, 3, 4, 5, 6, 7];

describe("blind replay of a handoff draft", () => {
  it("passes when every step was done as written and every expected state was seen", () => {
    const value = result(handoff567, nine, {
      4: { expected_states: [{ name: "即將開始", expected: "present", count: 1 }, { name: "進行中", expected: "present", count: 3 }, { name: "已結束", expected: "present", count: 5 }] },
    });
    expect(lintBlindReplay(handoff567, value)).toEqual([]);
  });

  it("rejects #567 step 4: the handoff promises three sections but dev had no upcoming activity", () => {
    // PM 報告 7346416927：清除篩選後只有「進行中 · 3」與「已結束 · 5」。
    const value = result(handoff567, nine, {
      4: { expected_states: [{ name: "即將開始", expected: "present", count: 0 }, { name: "進行中", expected: "present", count: 3 }, { name: "已結束", expected: "present", count: 5 }] },
    });
    const findings = lintBlindReplay(handoff567, value);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("state-missing");
    expect(findings[0]).toContain("步驟 4");
    expect(findings[0]).toContain("即將開始");
  });

  it("accepts things the handoff says must not appear when the runner saw none of them", () => {
    // 2026-12-06 實跑 #567：步驟 1 寫「沒有返回和右上角 X」，執行者如實記 0 筆，不該被當成缺資料。
    const value = result(handoff567, nine, {
      1: { expected_states: [{ name: "副標", expected: "present", count: 1 }, { name: "返回", expected: "absent", count: 0 }, { name: "右上角 X", expected: "absent", count: 0 }] },
    });
    expect(lintBlindReplay(handoff567, value)).toEqual([]);
  });

  it("rejects a step marked done when something the handoff says must not appear was seen", () => {
    const value = result(handoff567, nine, { 1: { expected_states: [{ name: "返回", expected: "absent", count: 1 }] } });
    const findings = lintBlindReplay(handoff567, value);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("state-unexpected: 步驟 1");
    expect(findings[0]).toContain("返回");
  });

  it("rejects #575 step 4: the PM browser cannot cut the network", () => {
    // PM 報告 7363837681：內建瀏覽器沒有可讓頁面離線再恢復的控制。
    const value = result(handoff575, seven, {
      4: { outcome: "blocked", observed: "建立打卡前就停下", blocker: { kind: "tool", needed: "能讓驗收頁離線再恢復連線的控制" } },
    });
    const findings = lintBlindReplay(handoff575, value);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain("step-blocked");
    expect(findings[0]).toContain("步驟 4");
    expect(findings[0]).toContain("PM 的工具做不到");
  });

  it("rejects a step whose observed result differs from the handoff expectation", () => {
    const value = result(handoff575, seven, { 2: { outcome: "mismatch", observed: "未選心情時「完成」仍可按" } });
    expect(lintBlindReplay(handoff575, value).join("\n")).toContain("step-mismatch: 步驟 2");
  });

  it("rejects a result that skips a step, so an untested step cannot be read as done", () => {
    const value = result(handoff575, [1, 2, 3, 5, 6, 7]);
    expect(lintBlindReplay(handoff575, value).join("\n")).toContain("step-coverage");
  });

  it("rejects a result recorded against an older version of the handoff", () => {
    const value = result(handoff567, nine);
    const edited = handoff567.replace("三個分區", "兩個分區");
    expect(edited).not.toBe(handoff567);
    expect(lintBlindReplay(edited, value).join("\n")).toContain("draft-drift");
  });

  it("rejects a run that was given more than the brief", () => {
    const value = { ...result(handoff567, nine), inputs: ["brief.md", "task.md"] };
    expect(lintBlindReplay(handoff567, value).join("\n")).toContain("extra-inputs");
  });

  it("rejects a blocked step that does not say what is missing", () => {
    const value = result(handoff575, seven, { 4: { outcome: "blocked", observed: "做不到" } });
    expect(lintBlindReplay(handoff575, value).join("\n")).toContain("步驟 4 標 blocked 卻沒有 blocker");
  });

  it("gives the runner the handoff text, the PM limits and the step list, and nothing about the answer", () => {
    const brief = blindReplayBrief(handoff575);
    expect(brief).toContain(handoff575);
    expect(brief).toContain(acceptanceDigest(handoff575));
    expect(brief).toContain("不可切斷網路");
    expect(brief).toContain('"absent"');
    expect(brief).toContain("1、2、3、4、5、6、7");
    expect(brief).not.toMatch(/BLOCKED|7363837681/);
  });
});

describe("acceptance-blind-replay CLI", () => {
  const cli = resolve("bin/pipeline/acceptance-blind-replay.ts");
  const run = (args: string[]) => spawnSync(process.execPath, ["--import", "tsx", cli, ...args], { encoding: "utf8" });

  it("exits 1 and names the step when the handoff cannot be followed, and 0 when it can", () => {
    const dir = mkdtempSync(join(tmpdir(), "blind-replay-"));
    try {
      const draft = join(dir, "draft.md"); writeFileSync(draft, handoff575);
      const blocked = join(dir, "blocked.json");
      writeFileSync(blocked, JSON.stringify(result(handoff575, seven, {
        4: { outcome: "blocked", observed: "建立打卡前就停下", blocker: { kind: "tool", needed: "離線控制" } },
      })));
      const ok = join(dir, "ok.json"); writeFileSync(ok, JSON.stringify(result(handoff575, seven)));

      const rejected = run(["check", blocked, "--draft", draft]);
      expect(rejected.status).toBe(1);
      expect(rejected.stderr).toContain("step-blocked: 步驟 4");

      const accepted = run(["check", ok, "--draft", draft]);
      expect(accepted.status).toBe(0);
      expect(accepted.stdout).toContain("不代表 PM 已驗收");

      const brief = join(dir, "brief.md");
      expect(run(["brief", draft, "--out", brief]).status).toBe(0);
      expect(readFileSync(brief, "utf8")).toContain(handoff575);

      // 文件寫的輸出位置是 $TASK/blind-replay/brief.md，新任務還沒有這個資料夾。
      const nested = join(dir, "blind-replay", "brief.md");
      expect(run(["brief", draft, "--out", nested]).status).toBe(0);
      expect(readFileSync(nested, "utf8")).toContain(handoff575);
    } finally { rmSync(dir, { recursive: true }); }
  });
});
