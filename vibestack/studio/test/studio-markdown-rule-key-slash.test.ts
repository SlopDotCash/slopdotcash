import { describe, expect, it } from "vitest";
import { ruleKey } from "../src/markdown.ts";

describe("ruleKey", () => {
  it("keeps a slash in a title from colliding with the separator", () => {
    expect(ruleKey("A / B", "C")).not.toBe(ruleKey("A", "B / C"));
    expect(ruleKey("Story", "Rule")).toBe("Story / Rule");
  });
});
