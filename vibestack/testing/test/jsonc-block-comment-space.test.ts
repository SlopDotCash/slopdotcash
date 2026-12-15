import { describe, expect, it } from "vitest";
import { stripJsonc } from "../../tasks.ts";

describe("stripJsonc block comments", () => {
  it("keeps the tokens a block comment separates apart", () => {
    expect(() => JSON.parse(stripJsonc('{"a": tru/*x*/e}'))).toThrow();
    expect(JSON.parse(stripJsonc('{"a": true /*x*/}'))).toEqual({ a: true });
  });
  it("keeps later tokens on their own line", () => {
    expect(stripJsonc('{\n/*a\nb*/"a": 1}').split("\n")).toHaveLength(3);
  });
});
