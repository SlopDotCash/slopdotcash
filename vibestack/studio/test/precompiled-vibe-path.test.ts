import { describe, expect, it } from "vitest";
import { insidePackagesDir } from "../vite.config.ts";

describe("insidePackagesDir", () => {
  it("allows ..-named directories but not parent traversal", () => {
    expect(insidePackagesDir("..foo/page.vibe")).toBe(true);
    expect(insidePackagesDir("../outside.vibe")).toBe(false);
    expect(insidePackagesDir("..")).toBe(false);
  });
});
