import { describe, expect, it } from "vitest";
import { expandBuiltins } from "../../parse.ts";

describe("expandBuiltins", () => {
  it("keeps the lines after a split builtin call on their lines", () => {
    const text = "pure val a = m.getOr\n  (k, 0)\npure val b = 1\n";
    const expanded = expandBuiltins(text, "mod");
    expect(expanded.text.split("\n").slice(0, 3)).toEqual([
      "pure val a = m.std_getOr_mod",
      "(k, 0)",
      "pure val b = 1",
    ]);
    expect(expanded.names).toEqual(["std_getOr_mod"]);
  });

  it("still expands a call written on one line", () => {
    expect(expandBuiltins("pure val a = m.getOr(k, 0)\n", "mod").text).toContain("m.std_getOr_mod(k, 0)");
  });
});
