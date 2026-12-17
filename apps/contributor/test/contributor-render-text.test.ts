// spec/contributor/rendering.md, "Substitution is one pass over the four published placeholders and any other SLOP placeholder refuses"
import { describe, expect, it } from "vitest";
import { substitute, withoutToken } from "../src/render/renderText.ts";

const values = {
  skillName: "contribute-to-eliza",
  projectId: "eliza",
  repository: "elizaOS/eliza",
  integrationBranch: "develop",
};

describe("substitute", () => {
  it("replaces the four published placeholders in one pass", () => {
    expect(
      substitute("{{SLOP_SKILL_NAME}} for {{SLOP_PROJECT_ID}} in {{SLOP_REPOSITORY}} on {{SLOP_INTEGRATION_BRANCH}}", values),
    ).toEqual({ kind: "substituted", text: "contribute-to-eliza for eliza in elizaOS/eliza on develop" });
  });

  it("keeps a fenced branch as one code span, widening the fence around backticks", () => {
    expect(substitute("base `{{SLOP_INTEGRATION_BRANCH}}`", values)).toEqual({ kind: "substituted", text: "base `develop`" });
    expect(substitute("base `{{SLOP_INTEGRATION_BRANCH}}`", { ...values, integrationBranch: "feat/`tick`" })).toEqual({
      kind: "substituted",
      text: "base `` feat/`tick` ``",
    });
    expect(substitute("``{{SLOP_INTEGRATION_BRANCH}}`", values)).toEqual({ kind: "substituted", text: "``develop`" });
  });

  it("refuses any other SLOP placeholder, including one joined by removing a known token", () => {
    expect(substitute("{{SLOP_UNKNOWN}}", values)).toEqual({ kind: "refusedPlaceholder" });
    expect(substitute("{{SLO{{SLOP_PROJECT_ID}}P_UNKNOWN}}", values)).toEqual({ kind: "refusedPlaceholder" });
  });

  it("substitutes a long template with sparse placeholders exactly", () => {
    const filler = "plain template text without placeholders. ".repeat(500);
    expect(substitute(`${filler}{{SLOP_PROJECT_ID}}${filler}`, values)).toEqual({
      kind: "substituted",
      text: `${filler}eliza${filler}`,
    });
  });
});

describe("withoutToken", () => {
  it("removes every non-overlapping occurrence and keeps the rest", () => {
    expect(withoutToken("a{{SLOP_PROJECT_ID}}b{{SLOP_PROJECT_ID}}c", "{{SLOP_PROJECT_ID}}")).toBe("abc");
    expect(withoutToken("aaaa", "aa")).toBe("");
    expect(withoutToken("abc", "x")).toBe("abc");
  });
});
