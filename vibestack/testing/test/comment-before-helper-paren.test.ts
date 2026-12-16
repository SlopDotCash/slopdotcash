import { describe, expect, it } from "vitest";
import { expandBuiltins, expandListHelpers } from "../../parse.ts";

describe("a comment before the parenthesis", () => {
  it("still expands a list helper and a builtin", () => {
    expect(expandListHelpers("xs.every /* all */ (x => x > 0)")).toContain(".foldl(");
    expect(expandListHelpers("xs.every // all\n(x => x > 0)")).toContain(".foldl(");
    expect(expandBuiltins("m.getOr /* fallback */ (k, 0)", "mod").text).toContain(".std_getOr_mod(");
    expect(expandListHelpers('s = "xs.every /* not code */ (x => x)"')).toContain(".every");
    expect(expandListHelpers("xs.every(x => x > 0)")).toContain(".foldl(");
  });
});
