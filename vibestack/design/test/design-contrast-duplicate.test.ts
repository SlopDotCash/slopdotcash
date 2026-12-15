import { describe, expect, it } from "vitest";
import { colorNames, contrastIssues, type Tokens } from "../tokens.ts";

describe("contrastIssues", () => {
  it("reports each failing pair once", () => {
    const theme = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0 0)"]));
    const issues = contrastIssues({ color: { light: theme, dark: theme } } as unknown as Tokens);
    expect(issues.length).toBeGreaterThan(0);
    expect(new Set(issues).size).toBe(issues.length);
    expect(issues.filter((issue) => issue.startsWith("color.light.muted-foreground on muted:"))).toHaveLength(1);
  });
});
