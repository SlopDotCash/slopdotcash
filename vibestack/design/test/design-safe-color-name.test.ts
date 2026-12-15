import { describe, expect, it } from "vitest";
import { colorNames, parseTokens } from "../tokens.ts";

const theme = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0 0)"]));
const base = { color: { light: theme, dark: theme }, radius: "0.5rem", font: { sans: "Inter", mono: "Mono" } };

describe("parseTokens color names", () => {
  it("refuses a color named for a safe-area inset, whose custom property it would share", () => {
    for (const name of ["safe-top", "safe-bottom", "safe-left", "safe-right"]) {
      expect(() => parseTokens({ ...base, color: { light: { ...theme, [name]: "oklch(0.5 0.1 200)" }, dark: theme } }))
        .toThrow(`color.light.${name}`);
    }
  });

  it("still accepts an ordinary palette color", () => {
    expect(parseTokens({ ...base, color: { light: { ...theme, brand: "oklch(0.5 0.1 200)" }, dark: theme } }).color.light.brand)
      .toBe("oklch(0.5 0.1 200)");
  });

  it("refuses a safe-area color name in dark too, through its required light twin", () => {
    expect(() => parseTokens({ ...base, color: { light: { ...theme, "safe-top": "oklch(0.5 0.1 200)" }, dark: { ...theme, "safe-top": "oklch(0.5 0.1 200)" } } }))
      .toThrow("color.light.safe-top");
    expect(() => parseTokens({ ...base, color: { light: theme, dark: { ...theme, "safe-top": "oklch(0.5 0.1 200)" } } }))
      .toThrow("color.dark.safe-top: no light value");
  });
});
