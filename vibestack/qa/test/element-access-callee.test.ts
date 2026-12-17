import { describe, expect, it } from "vitest";
import { parseTestBlocks } from "../cli.ts";
describe("parseTestBlocks element-access callees", () => {
  it("sees it['only'] and describe['skip'] as test blocks", () => {
    const parsed = parseTestBlocks("x.test.ts", "describe['skip']('suite', () => { it["only"]('works', () => {}); });");
    expect(parsed.hasDynamicBlock).toBe(false);
    expect(parsed.blocks.map((b) => b.fullName)).toEqual(["suite", "suite works"]);
  });
  it("treats a computed modifier as dynamic", () => {
    const parsed = parseTestBlocks("x.test.ts", "it[modifier]('works', () => {});");
    expect(parsed.hasDynamicBlock).toBe(true);
    expect(parsed.blocks).toEqual([]);
  });
});
