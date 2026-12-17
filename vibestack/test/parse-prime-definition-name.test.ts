import { describe, expect, it } from "vitest";
import { parseSpec } from "../parse.ts";

const spec = (code: string) => [
  "# Foo", "", "## Story: primes", "", "### A primed definition", "",
  "```quint", code, "```", "",
].join("\n");

describe("parseSpec prime definition names", () => {
  it("records the whole primed name", () => {
    const parsed = parseSpec(".", "spec/foo.md", spec("pure def foo'(x: int): int = x"));
    expect(parsed.rules[0].defs).toContain("foo'");
    const plain = parseSpec(".", "spec/foo.md", spec("pure def foo(x: int): int = x"));
    expect(plain.rules[0].defs).toContain("foo");
  });
});
