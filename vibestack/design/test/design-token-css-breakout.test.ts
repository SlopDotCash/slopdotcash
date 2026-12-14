import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTokens } from "../tokens.ts";

const here = (file: string) => resolve(import.meta.dirname, file);
const dir = [here("../../../packages/design-system"), here("../../../../../template/packages/design-system"), here("../../../../../packages/design-system")].find((candidate) => existsSync(join(candidate, "tokens.json"))) ?? here("../../../packages/design-system");
const fixture = JSON.parse(readFileSync(join(dir, "tokens.json"), "utf8")) as { font: { sans: string } };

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

  it("rejects blank, backslash, and unbalanced values", () => {
    for (const v of ["   ", "Inter" + String.fromCharCode(92), "rgb(0 0 0", "Inter)", "Inter[", '"Inter', "Inter'"]) {
      expect(() => parseTokens(withFont(v))).toThrow(/font\.sans/);
    }
  });

  it("still accepts an ordinary font stack", () => {
    expect(() => parseTokens(withFont("Inter, system-ui, sans-serif"))).not.toThrow();
  });
});
