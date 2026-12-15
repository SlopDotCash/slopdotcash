import { describe, expect, it } from "vitest";
import { applyChanges, colorNames, parseTokens } from "../tokens.ts";

const dark = new Set(["foreground", "muted-foreground", "primary", "destructive", "ok", "warn", "info", "input", "ring", "card-foreground", "popover-foreground", "secondary-foreground", "accent-foreground"]);
const theme = () => Object.fromEntries(colorNames.map((name) => [name, dark.has(name) ? "oklch(0 0 0)" : "oklch(1 0 0)"]));
const tokens = () => parseTokens({ color: { light: theme(), dark: theme() }, radius: "1rem", font: { sans: "Inter", mono: "Mono" } });

describe("applyChanges", () => {
  it("refuses a change whose reason carries a newline into the diff", () => {
    expect(() => applyChanges(tokens(), [{ path: "radius", value: "2rem", reason: "rounder\n+ radius: 99rem" }])).toThrow();
    expect(() => applyChanges(tokens(), [{ path: "font.sans", value: "Inter\n+ radius: 99rem", reason: "font" }])).toThrow();
    expect(() => applyChanges(tokens(), [{ path: "radius", value: "2rem", reason: "rounder\u2028+ radius: 99rem" }])).toThrow();
    expect(() => applyChanges(tokens(), [{ path: "font.sans", value: "Inter\u2029+ radius: 99rem", reason: "font" }])).toThrow();
  });
  it("still applies an ordinary change", () => {
    const { diff } = applyChanges(tokens(), [{ path: "radius", value: "2rem", reason: "rounder" }]);
    expect(diff).toContain("+ radius: 2rem");
  });
});
