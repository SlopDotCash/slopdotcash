import { describe, expect, it } from "vitest";
import { preToolReply } from "../../guard.ts";

describe("preToolReply", () => {
  it("answers nothing when deciding the call throws", () => {
    expect(preToolReply({ tool_name: "Write" }, "/repo", () => { throw new Error("boom"); })).toBe("");
  });
  it("still answers a refusal the decider returns", () => {
    expect(preToolReply({}, "/repo", () => ({ kind: "deny", reason: "no" }))).toContain('"permissionDecision":"deny"');
  });
});
