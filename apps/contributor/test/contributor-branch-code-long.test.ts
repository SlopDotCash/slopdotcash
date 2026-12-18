// spec/contributor/rendering.md, "Substitution is one pass over the four published placeholders and any other SLOP placeholder refuses"
import { describe, expect, it } from "vitest";
import { branchCode } from "../src/render/renderText.ts";

describe("branchCode", () => {
  it("fences a long branch value without recursing over every character", () => {
    const long = `${"a".repeat(200_000)}\`\``;
    expect(branchCode(long)).toBe(`\`\`\` ${long} \`\`\``);
    expect(branchCode("main")).toBe("`main`");
    expect(branchCode("a``b")).toBe("``` a``b ```");
  });
});
