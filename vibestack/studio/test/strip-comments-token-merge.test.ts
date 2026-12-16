import { describe, expect, it } from "vitest";
import { stripComments } from "../src/graph.ts";

describe("stripComments", () => {
  it("a block comment does not merge the tokens around it", () => {
    expect(stripComments("a/*x*/b")).toBe("a b");
    expect(stripComments("a /*x*/ b")).toBe("a   b");
    expect(stripComments('s = "/*not a comment*/"')).toBe('s = "/*not a comment*/"');
    expect(stripComments("a//x\nb")).toBe("a\nb");
  });
});
