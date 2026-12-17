import { describe, expect, it } from "vitest";
import { parseRustLetBinding } from "../lint-polyglot.ts";
const tokens = (source: string) => [...source.matchAll(/[A-Za-z_][A-Za-z0-9_]*|::|\S/g)].map((match) => ({ kind: /^[A-Za-z_]/.test(match[0]) ? "ident" as const : "punct" as const, text: match[0], line: 1 }));
const binding = (source: string) => { const code = tokens(source); const parsed = parseRustLetBinding(code, 0, code.length); return parsed && { names: parsed.varNames, assigned: code[parsed.eqIdx]?.text }; };
describe("parseRustLetBinding", () => {
  it("collects every destructured binding", () => {
    expect(binding("let (mut a, b) = pair;")?.names).toEqual(["a", "b"]);
    expect(binding("let Some(x) = value;")?.names).toEqual(["x"]);
    expect(binding("let Point { x, y: renamed } = point;")?.names).toEqual(["x", "renamed"]);
    expect(binding("let plain = value;")?.names).toEqual(["plain"]);
  });
  it("finds the assignment after a generic type annotation", () => {
    const parsed = binding("let value: Foo<T = U> = make();");
    expect(parsed?.names).toEqual(["value"]);
    expect(parsed?.assigned).toBe("=");
  });
});
