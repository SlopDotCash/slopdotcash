import { describe, expect, it } from "vitest";
import { expandBuiltins } from "../../parse.ts";

describe("expandBuiltins", () => {
  it("keeps a builtin call split across lines on its own lines", () => {
    const { text } = expandBuiltins("pure def f(xs) = xs.getOr\n  (k, 0)\npure def g = 1", "m");
    expect(text.split("\n").slice(0, 3)).toEqual([
      "pure def f(xs) = xs.std_getOr_m",
      "(k, 0)",
      "pure def g = 1",
    ]);
  });

  it("still renames a builtin call written on one line", () => {
    expect(expandBuiltins("pure def f(xs) = xs.getOr(k, 0)", "m").text).toContain("xs.std_getOr_m(k, 0)");
  });
});
