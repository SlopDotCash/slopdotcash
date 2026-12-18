import { describe, expect, it } from "vitest";
import { outlineOf, ruleKey, textOf } from "../src/markdown.ts";

describe("studio markdown outline", () => {
  it("rule keys do not collide when a title carries the separator", () => {
    expect(ruleKey("A / B", "C")).not.toBe(ruleKey("A", "B / C"));
    expect(ruleKey("Story", "Rule")).toBe("Story / Rule");
  });

  it("rules before the first story round-trip without an invented empty heading", () => {
    const text = "### Orphan rule\nbody\n";
    expect(textOf(outlineOf("spec.md", text))).toBe(text);
  });

  it("tidy ends non-empty text with exactly one newline", () => {
    expect(textOf(outlineOf("spec.md", "# T\nintro"), true)).toBe("# T\nintro\n");
    expect(textOf(outlineOf("spec.md", "# T\nintro\n\n\n"), true)).toBe("# T\nintro\n");
  });
});
