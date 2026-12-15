import { describe, expect, it } from "vitest";
import { simulated } from "../../gen/harness.ts";

const opaques = [{ name: "f", params: [{ name: "p0" }, { name: "p1" }], result: { kind: "bool" }, laws: [] }] as never;
const one = [{ name: "f", params: [{ name: "p0" }], result: { kind: "bool" }, laws: [] }] as never;

describe("simulated", () => {
  it("turns a multiline opaque declaration into its table, on its own lines", () => {
    const qnt = [
      "module m {",
      "  const f: (",
      "    int, // the count",
      "    str",
      "  ) =>",
      "    bool // whether it holds",
      "  pure def g(x: int): bool = f(x, \"a\")",
      "}",
      "",
    ].join("\n");
    const out = simulated(qnt, opaques);
    expect(out).toContain(
      "var opaque_f: (int, str) -> bool var opaque_f_else: bool def f(p0, p1) = "
      + "if (opaque_f.keys().contains((p0, p1))) opaque_f.get((p0, p1)) else opaque_f_else // whether it holds",
    );
    expect(out.split("\n")).toHaveLength(qnt.split("\n").length);
    expect(out).toContain("def g(x: int): bool");
    expect(out).not.toContain("const f");
  });

  it("reads the argument list to its matching paren where the result is a function type", () => {
    const out = simulated("module m {\n  const f: (int) => (int) => int\n}\n", one);
    expect(out).toContain("var opaque_f: int -> ((int) => int) var opaque_f_else: (int) => int def f(p0)");
  });

  it("reads past a block comment holding an unbalanced paren, and one spanning lines after the result", () => {
    const qnt = [
      "module m {",
      "  const f: (int /* the count (unbalanced */, str) => bool /* whether",
      "    it holds */",
      "  pure def g(x: int): bool = f(x, \"a\")",
      "}",
      "",
    ].join("\n");
    const out = simulated(qnt, opaques);
    expect(out).toContain("var opaque_f: (int, str) -> bool var opaque_f_else: bool def f(p0, p1)");
    expect(out).not.toContain("/*");
    expect(out.split("\n")).toHaveLength(qnt.split("\n").length);
    expect(out).toContain("def g(x: int): bool");
  });

  it("rewrites a one-line declaration as before and leaves other consts alone", () => {
    const qnt = "module m {\n  const f: (int, str) => bool\n  const limit: int\n}\n";
    const out = simulated(qnt, opaques);
    expect(out).toContain("var opaque_f: (int, str) -> bool");
    expect(out).toContain("const limit: int");
  });
});
