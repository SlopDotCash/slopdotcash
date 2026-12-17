import { describe, expect, it } from "vitest";
import { parseTestBlocks } from "../cli.ts";
describe("parseTestBlocks template titles", () => {
  it("accepts a static template-literal title", () => {
    const parsed = parseTestBlocks("x.test.ts", "describe(`suite`, () => { it(`works`, () => {}); });");
    expect(parsed.hasDynamicBlock).toBe(false);
    expect(parsed.blocks.map((b) => b.fullName)).toEqual(["suite", "suite works"]);
  });
  it("still treats an interpolated title as dynamic", () => {
    const parsed = parseTestBlocks("x.test.ts", "it(`works ${name}`, () => {});");
    expect(parsed.hasDynamicBlock).toBe(true);
  });
});
