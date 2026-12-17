import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildTokenProject } from "../project.ts";

const tokens = {
  color: { light: {}, dark: {} }, radius: "4px", font: {}, shadow: {}, dropShadow: {},
  motion: { duration: {}, ease: {} }, gradient: {}, safe: {}, focus: {}, rounded: {},
  breakpoint: {}, text: {}, blur: {}, animate: {}, weight: {}, leading: {}, tracking: {}, z: {}, keyframes: {},
} as never;

describe("buildTokenProject", () => {
  it("writes nothing when design.md cannot be synced", () => {
    const dir = mkdtempSync(join(tmpdir(), "vibestack-design-"));
    writeFileSync(join(dir, "design.md"), "# Design\n");
    expect(() => buildTokenProject(dir, tokens)).toThrow(/tokens:start/);
    expect(existsSync(join(dir, "generated", "tokens.css"))).toBe(false);
    expect(existsSync(join(dir, "generated", "theme.css"))).toBe(false);
  });

  it("still builds when the markers are present", () => {
    const dir = mkdtempSync(join(tmpdir(), "vibestack-design-"));
    writeFileSync(join(dir, "design.md"), "<!-- tokens:start -->\n<!-- tokens:end -->\n");
    expect(buildTokenProject(dir, tokens).length).toBeGreaterThan(0);
    expect(existsSync(join(dir, "generated", "tokens.css"))).toBe(true);
  });
});
