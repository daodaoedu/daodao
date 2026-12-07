import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkAcceptanceHandoff, labelsAfterChange, skipReasonError, type HandoffComment } from "../acceptance.js";
import { ENGINEERING_ACCEPTANCE_LABEL, PM_LOGIN } from "../types.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/acceptance");
const fixture = (name: string) => readFileSync(join(dir, name), "utf8");

let seq = 0;
const comment = (body: string, over: Partial<HandoffComment> = {}): HandoffComment => {
  seq += 1;
  return {
    body,
    url: `https://github.com/daodaoedu/daodao/issues/1#issuecomment-${seq}`,
    author: "vincentxuu",
    createdAt: `2026-12-07T10:${String(seq).padStart(2, "0")}:00Z`,
    ...over,
  };
};

/** 通過 lintAcceptanceComment 的交接留言（#575 實際發出、PM 驗收工具讀得到的版本） */
const goodHandoff = fixture("575-handoff.md");

describe("checkAcceptanceHandoff（board.ts set <n> acceptance 的關卡）", () => {
  it("擋下 #614 手寫的工程驗證留言：沒有請驗收標記、標題與 PM 步驟", () => {
    const { problems } = checkAcceptanceHandoff([comment(fixture("614-freeform-handoff.md"))], []);

    expect(problems.join("\n")).toMatch(/daodao:acceptance-request/);
  });

  it("擋下 #615 手寫的「請 PM 驗收」留言", () => {
    const { problems } = checkAcceptanceHandoff([comment(fixture("615-freeform-handoff.md"))], []);

    expect(problems.join("\n")).toMatch(/daodao:acceptance-request/);
  });

  it("卡片沒有任何請驗收留言時擋下", () => {
    const { problems } = checkAcceptanceHandoff([comment("PR 已 merge，dev 冒煙通過。")], []);

    expect(problems.join("\n")).toMatch(/找不到/);
  });

  it("最新的請驗收留言符合範本時放行", () => {
    expect(checkAcceptanceHandoff([comment("開發進度更新"), comment(goodHandoff)], [])).toEqual({
      problems: [],
      warnings: [],
    });
  });

  it("舊的合格留言之後又手寫一則請 PM 驗收時擋下（PM 工具不會退回去用舊的）", () => {
    const { problems } = checkAcceptanceHandoff(
      [comment(goodHandoff), comment(fixture("615-freeform-handoff.md"))],
      []
    );

    expect(problems.join("\n")).toMatch(/daodao:acceptance-request/);
  });

  it("PM 自己的留言與 PM 的驗收報告不算交接留言", () => {
    const comments = [
      comment(goodHandoff),
      comment("<!-- daodao:acceptance-report spec=1 result=BLOCKED -->\n請重新請驗收", { author: PM_LOGIN }),
      comment("麻煩重新請驗收", { author: PM_LOGIN }),
    ];

    expect(checkAcceptanceHandoff(comments, []).problems).toEqual([]);
  });

  it("帶標記但沒有 @PM 時擋下（範本要求同一則留言兩者都有）", () => {
    const broken = goodHandoff.replaceAll("@peggy1213-create", "@someone");

    expect(checkAcceptanceHandoff([comment(broken)], []).problems.join("\n")).toMatch(/peggy1213-create/);
  });

  it("帶標記與 @PM、但其他文字規則未過時只警告不擋（PM 工具靠標記找留言，#567「重新請驗收」標題已被 PM 驗收過）", () => {
    const variant = goodHandoff.replace(/^## 🙋 請驗收/m, "## 🙋 重新請驗收");
    const result = checkAcceptanceHandoff([comment(variant)], []);

    expect(result.problems).toEqual([]);
    expect(result.warnings.join("\n")).toMatch(/pm-heading-missing/);
  });

  it("補充留言提到「請驗收留言／請驗收步驟」不算新的交接（#554、#546 的補充）", () => {
    const comments = [
      comment(goodHandoff),
      comment("工程品質補充（不取代既有請驗收留言，也不修改 PM 七步驗收）"),
      comment("PM 驗收 AC-06 時照這個標準判斷即可；[請驗收步驟](https://github.com/x)"),
    ];

    expect(checkAcceptanceHandoff(comments, []).problems).toEqual([]);
  });

  it("工程驗收卡不進 Acceptance", () => {
    const { problems } = checkAcceptanceHandoff([comment(goodHandoff)], [ENGINEERING_ACCEPTANCE_LABEL]);

    expect(problems.join("\n")).toMatch(ENGINEERING_ACCEPTANCE_LABEL);
  });
});

describe("board.ts set accept 的參數（review 回饋）", () => {
  it("同一次指令加上 acceptance:engineering 也擋下；同時拔掉則以拔掉後的標籤判斷", () => {
    const good = [comment(goodHandoff)];

    expect(checkAcceptanceHandoff(good, labelsAfterChange([], [ENGINEERING_ACCEPTANCE_LABEL], [])).problems).not.toEqual([]);
    expect(
      checkAcceptanceHandoff(good, labelsAfterChange([ENGINEERING_ACCEPTANCE_LABEL], [], [ENGINEERING_ACCEPTANCE_LABEL]))
        .problems
    ).toEqual([]);
  });

  it("--skip-handoff-check 的原因不能是空白或下一個參數", () => {
    expect(skipReasonError(["set", "1", "accept", "--skip-handoff-check", "--add-label", "x"])).toMatch(/原因/);
    expect(skipReasonError(["set", "1", "accept", "--skip-handoff-check"])).toMatch(/原因/);
    expect(skipReasonError(["set", "1", "accept", "--skip-handoff-check", "  "])).toMatch(/原因/);
    expect(skipReasonError(["set", "1", "accept", "--skip-handoff-check", "PM 口頭確認改人工驗收"])).toBeNull();
    expect(skipReasonError(["set", "1", "accept"])).toBeNull();
  });
});
