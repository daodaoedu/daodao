#!/usr/bin/env tsx
/**
 * 交接前盲測重播：讓一個只拿到交接留言的獨立 session 照字面操作，
 * 在交給 PM 之前先找出「缺資料、帳號不符、PM 工具做不到、步驟看不懂」。
 *
 *   brief <draft.md> [--out <brief.md>]      產生只含交接原文與 PM 限制的任務說明
 *   check <result.json> --draft <draft.md>   檢查盲測結果；任一步做不到就 exit 1
 *
 * 這支只檢查結果的結構、與草稿的綁定，以及每一步是否照寫的做完。
 * 它無法證明執行者真的沒看過其他資料，也不代表 PM 已驗收。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { acceptanceDigest, acceptanceStepLines } from "./acceptance-coverage.js";

export const BLOCKER_KINDS = ["data", "account", "tool", "unclear"] as const;

// expected 分開記「應該看到」與「應該沒有」：2026-12-06 第一次實跑時，執行者把「沒有返回鈕」如實記成 0 筆，
// 舊版一律當成缺資料，九步全做完仍報九筆 state-missing。
const stateSchema = z.object({
  name: z.string().trim().min(1),
  expected: z.enum(["present", "absent"]),
  count: z.number().int().min(0),
}).strict();
const stepSchema = z.object({
  number: z.number().int().positive(),
  outcome: z.enum(["done", "blocked", "mismatch"]),
  observed: z.string().trim().min(1),
  expected_states: z.array(stateSchema).default([]),
  blocker: z.object({ kind: z.enum(BLOCKER_KINDS), needed: z.string().trim().min(1) }).strict().optional(),
}).strict();

export const blindReplaySchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("blind-replay"),
  draft_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  inputs: z.array(z.string().trim().min(1)).min(1),
  started_at: z.string().datetime({ offset: true }),
  finished_at: z.string().datetime({ offset: true }),
  steps: z.array(stepSchema),
}).strict();
export type BlindReplay = z.infer<typeof blindReplaySchema>;

const BLOCKER_LABEL: Record<(typeof BLOCKER_KINDS)[number], string> = {
  data: "缺資料",
  account: "帳號或角色不符",
  tool: "PM 的工具做不到",
  unclear: "步驟無法照字面執行",
};

/** 回傳 findings；空陣列代表每一步都能照交接原文做完。 */
export function lintBlindReplay(draft: string, value: unknown): string[] {
  const parsed = blindReplaySchema.safeParse(value);
  if (!parsed.success) {
    return parsed.error.issues.map(issue => `invalid-result: ${issue.path.join(".") || "(root)"} ${issue.message}`);
  }
  const result = parsed.data;
  const findings: string[] = [];
  if (result.draft_sha256 !== acceptanceDigest(draft)) {
    findings.push("draft-drift: 盲測結果綁定的不是這份交接稿；交接稿改過就要重跑盲測");
  }
  if (result.inputs.length !== 1) {
    findings.push("extra-inputs: 盲測只能拿到 brief 一份輸入；多給的資料會讓它測不出交接稿的缺口");
  }
  if (Date.parse(result.started_at) > Date.parse(result.finished_at)) {
    findings.push("invalid-result: started_at 晚於 finished_at");
  }
  const planned = [...acceptanceStepLines(draft).keys()];
  if (!planned.length) findings.push("no-steps: 交接稿沒有可解析的「驗收步驟」編號清單");
  const actual = result.steps.map(step => step.number);
  if (planned.join(",") !== actual.join(",")) {
    findings.push(`step-coverage: 交接稿步驟為 ${planned.join(",") || "(無)"}，盲測結果為 ${actual.join(",") || "(無)"}；每一步都要各有一筆、順序相同`);
  }
  for (const step of result.steps) {
    if (step.outcome === "blocked") {
      if (!step.blocker) {
        findings.push(`invalid-result: 步驟 ${step.number} 標 blocked 卻沒有 blocker`);
        continue;
      }
      findings.push(`step-blocked: 步驟 ${step.number}（${BLOCKER_LABEL[step.blocker.kind]}）需要：${step.blocker.needed}`);
      continue;
    }
    if (step.blocker) findings.push(`invalid-result: 步驟 ${step.number} 不是 blocked 卻帶 blocker`);
    if (step.outcome === "mismatch") {
      findings.push(`step-mismatch: 步驟 ${step.number} 看到的結果與交接預期不同：${step.observed}`);
      continue;
    }
    for (const state of step.expected_states) {
      if (state.expected === "present" && state.count === 0) {
        findings.push(`state-missing: 步驟 ${step.number} 預期會看到「${state.name}」，現場是 0 筆；補資料或把該條 AC 列為待補`);
      }
      if (state.expected === "absent" && state.count > 0) {
        findings.push(`state-unexpected: 步驟 ${step.number} 預期不該出現「${state.name}」，現場有 ${state.count} 筆；這一步應記為 mismatch`);
      }
    }
  }
  return findings;
}

export function blindReplayBrief(draft: string): string {
  const steps = [...acceptanceStepLines(draft).keys()];
  if (!steps.length) throw new Error("交接稿沒有可解析的「驗收步驟」編號清單");
  return `# 照這份留言操作一次

下面是一則寫給 PM 的請驗收留言。請完全照留言的字面，在 dev 網站逐步操作，回報每一步能不能做完。

## 你只有這些

- 只有這份說明。不要讀 repo、issue、PR、其他留言或任何任務紀錄，也不要問寫留言的人。
- 只用留言指定的帳號與網址；留言沒寫清楚用哪個帳號、哪筆資料，就是這一步做不到。
- 只在瀏覽器畫面上操作。不可呼叫 API、不可查資料庫、不可改程式。
- 不可切斷網路、不可攔截或竄改請求、不可注入錯誤；留言要求這類操作，就是這一步做不到。
- 留言指定視窗尺寸時，設定後讀回實際寬高；設不到指定尺寸，就是這一步做不到。
- 不建立留言沒要求的資料來湊條件。留言說「應該看到 A、B、C 三區」，畫面只有兩區，就照實記錄。

## 每一步怎麼判定

- \`done\`：照寫的做完，而且看到留言寫的預期結果。
- \`mismatch\`：做得到，但看到的結果和留言寫的預期不同。
- \`blocked\`：做不到。\`blocker.kind\` 擇一：\`data\`（缺需要的資料或狀態）、\`account\`（帳號或角色不符）、\`tool\`（需要上面禁止或你做不到的操作）、\`unclear\`（步驟寫得不夠清楚，無法照做）。\`blocker.needed\` 寫清楚還缺什麼。

留言的預期裡每提到一種狀態、分區、標籤或選項（例如「即將開始／進行中／已結束」），都在 \`expected_states\` 記一筆：名稱、留言的預期（\`expected\`）與現場實際看到的筆數（\`count\`）。留言說應該看到的記 \`"present"\`，留言說不該出現的（例如「沒有返回」「不能左右滑動」）記 \`"absent"\`。應該看到卻沒看到就記 0，不要省略。

## 回報格式

把結果寫成一個 JSON 檔，欄位如下，不要加其他欄位：

\`\`\`json
{
  "schemaVersion": 1,
  "kind": "blind-replay",
  "draft_sha256": "${acceptanceDigest(draft)}",
  "inputs": ["<這份說明的檔名>"],
  "started_at": "<ISO 8601，含時區>",
  "finished_at": "<ISO 8601，含時區>",
  "steps": [
    {
      "number": ${steps[0]},
      "outcome": "done",
      "observed": "<實際看到什麼>",
      "expected_states": [{ "name": "<狀態名稱>", "expected": "present", "count": 0 }]
    }
  ]
}
\`\`\`

要回報的步驟編號：${steps.join("、")}。每一步各一筆，順序相同。

## 請驗收留言原文

${draft}`;
}

function main(argv: string[]): number {
  const [command, file, ...rest] = argv;
  const option = (name: string) => {
    const index = rest.indexOf(name);
    return index >= 0 ? rest[index + 1] : undefined;
  };
  try {
    if (command === "brief" && file) {
      const brief = blindReplayBrief(readFileSync(file, "utf8"));
      const out = option("--out");
      if (out) {
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, brief);
      } else process.stdout.write(brief);
      return 0;
    }
    if (command === "check" && file && option("--draft")) {
      const findings = lintBlindReplay(readFileSync(option("--draft")!, "utf8"), JSON.parse(readFileSync(file, "utf8")));
      if (findings.length) {
        for (const finding of findings) console.error(`acceptance-blind-replay: ${finding}`);
        console.error("acceptance-blind-replay: FAIL; 交接稿還不能照字面做完，先修正再交給 PM");
        return 1;
      }
      console.log("acceptance-blind-replay: OK; 每一步都能照交接原文做完（不代表 PM 已驗收）");
      return 0;
    }
  } catch (error) {
    console.error(`acceptance-blind-replay: ${(error as Error).message}`);
    return 1;
  }
  console.error("usage: acceptance-blind-replay.ts brief <draft.md> [--out <brief.md>] | check <result.json> --draft <draft.md>");
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
