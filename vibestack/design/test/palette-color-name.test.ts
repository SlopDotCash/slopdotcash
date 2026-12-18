import { describe, expect, it } from "vitest";
import { colorNames, parseTokens } from "../tokens.ts";

const tokensWith = (extra: Record<string, string>) => {
  const base = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 200)"]));
  return {
    color: { light: { ...base, ...extra }, dark: { ...base, ...extra } },
    radius: "0.5rem",
    font: { sans: "Inter", mono: "Mono" },
  };
};

describe("parseTokens color names", () => {
  it("refuses a Tailwind palette color name", () => {
    expect(() => parseTokens(tokensWith({ "red-500": "oklch(0.5 0.1 20)" }))).toThrow(/red-500/);
  });
  it("keeps a project palette name", () => {
    expect(parseTokens(tokensWith({ lilac: "oklch(0.5 0.1 300)" })).color.light.lilac).toBe("oklch(0.5 0.1 300)");
  });
});
