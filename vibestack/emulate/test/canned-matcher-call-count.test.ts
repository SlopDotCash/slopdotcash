import { describe, expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";

describe("createCannedMatcher", () => {
  it("counts a strict unmatched request as a call", () => {
    const matcher = createCannedMatcher({ rules: [{ textContains: "hello", respond: "hi" }] });
    expect(() => matcher.match({ text: "bye" })).toThrow(/unmatched/);
    expect(matcher.callCount).toBe(1);
    expect(matcher.calls.map((c) => c.ruleId)).toEqual(["<unmatched>"]);
    expect(matcher.match({ text: "hello" })).toBe("hi");
    expect(matcher.callCount).toBe(2);
  });
});
