import { describe, expect, it } from "vitest";
import { colorNames, parseTokens } from "../tokens.ts";

const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 200)"]));
const input = (radius: string) => ({
  color: { light: colors, dark: colors },
  radius,
  font: { sans: "Inter", mono: "Mono" },
  rounded: { none: "0.0" },
  blur: { none: "0" },
  text: { zero: "0" },
  breakpoint: { sm: "0" },
});

describe("parseTokens", () => {
  it("reads a unitless zero as a zero length", () => {
    const tokens = parseTokens(input("0"));
    expect(tokens.radius).toBe("0px");
    expect(tokens.rounded.none).toBe("0px");
    expect(tokens.blur.none).toBe("0px");
    expect(tokens.text.zero).toBe("0px");
    expect(tokens.breakpoint.sm).toBe("0px");
    expect(parseTokens(input("1rem")).radius).toBe("1rem");
    expect(() => parseTokens(input("20"))).toThrow(/a length in rem or px/);
  });
});
