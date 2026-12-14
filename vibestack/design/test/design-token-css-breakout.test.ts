import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseTokens } from "../tokens.ts";

const fixture = JSON.parse(readFileSync(new URL("../../../packages/design-system/tokens.json", import.meta.url), "utf8")) as Record<string, any>;

function withFont(value: string): unknown {
  const tokens = structuredClone(fixture);
  tokens.font.sans = value;
  return tokens;
}

describe("design token CSS breakout", () => {
  it("rejects semicolons and braces in text token values", () => {
    expect(() => parseTokens(withFont("Inter; } body { color: red"))).toThrow(/font\.sans/);
  });

  it("rejects CSS comments in text token values", () => {
    expect(() => parseTokens(withFont("Inter /* comment */"))).toThrow(/font\.sans/);
    expect(() => parseTokens(withFont("Inter */"))).toThrow(/font\.sans/);
  });

  it("rejects blank, backslash, and unbalanced values", () => { for (const v of ['   ', 'Inter' + String.fromCharCode(92), 'rgb(0 0 0', 'Inter)', 'Inter[', '"Inter', "Inter'"]) expect(() => parseTokens(withFont(v))).toThrow(/font\.sans/); }); it("still accepts an ordinary font stack", () => {
    expect(() => parseTokens(withFont("Inter, system-ui, sans-serif"))).not.toThrow();
  });
});
