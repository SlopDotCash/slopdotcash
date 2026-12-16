import { describe, expect, it } from "vitest";
import { colorNames, parseTokens } from "../tokens.ts";

const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 200)"]));
const input = (dropShadow: Record<string, string>) => ({
  color: { light: colors, dark: colors },
  radius: "1rem",
  font: { sans: "Inter", mono: "Mono" },
  dropShadow,
});

describe("parseTokens", () => {
  it("refuses a drop-shadow token named for a color", () => {
    expect(() => parseTokens(input({ primary: "0 1px 2px rgb(0 0 0 / 0.2)" }))).toThrow(/dropShadow\.primary: also a color/);
    expect(parseTokens(input({ card: "0 1px 2px rgb(0 0 0 / 0.2)" })).dropShadow.card).toBe("0 1px 2px rgb(0 0 0 / 0.2)");
  });
});
