// spec/contributor/rendering.md, "Substitution is one pass over the four published placeholders and any other SLOP placeholder refuses"
import { describe, expect, it } from "vitest";
import { branchCode, longestBacktickRun } from "../src/render/renderText.ts";

describe("branch code fence", () => {
  it("renders a long branch name without recursing over every character", () => {
    const long = "a".repeat(100_000);
    expect(branchCode(long)).toBe(`\`${long}\``);
    expect(longestBacktickRun("a``b```c", 8)).toBe(3);
    expect(branchCode("a``b")).toBe("``` a``b ```");
  });
});
