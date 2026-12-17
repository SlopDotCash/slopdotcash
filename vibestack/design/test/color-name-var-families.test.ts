import { describe, expect, it } from "vitest";
import { colorNames, parseTokens } from "../tokens.ts";
const tokens = (extra: Record<string, string>) => {
  const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 180)"]));
  return { color: { light: { ...colors, ...extra }, dark: { ...colors } }, radius: "1rem", font: { sans: "sans", mono: "mono" } };
};
describe("color names that collide with other token variables", () => {
  it("refuses a color named for a blur or color variable", () => {
    expect(() => parseTokens(tokens({ "blur-sm": "oklch(0.5 0.1 180)" }))).toThrow(/blur-sm/);
    expect(() => parseTokens(tokens({ "color-primary": "oklch(0.5 0.1 180)" }))).toThrow(/color-primary/);
    expect(() => parseTokens(tokens({ "animate-spin": "oklch(0.5 0.1 180)" }))).toThrow(/animate-spin/);
  });
  it("still accepts an ordinary palette color", () => {
    expect(() => parseTokens(tokens({ lilac: "oklch(0.5 0.1 180)" }))).not.toThrow();
  });
});
