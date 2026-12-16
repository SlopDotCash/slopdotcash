import { describe, expect, it } from "vitest";
import { swiftStrLit } from "../swift.ts";

describe("swiftStrLit", () => {
  it("writes control characters as Swift unicode escapes", () => {
    expect(swiftStrLit("a\bb\fc\u0001d\u007f")).toBe('"a\\u{8}b\\u{c}c\\u{1}d\\u{7f}"');
    expect(swiftStrLit('say "hi"\\\n\t')).toBe('"say \\"hi\\"\\\\\\n\\t"');
    expect(swiftStrLit("café")).toBe('"café"');
  });
});
