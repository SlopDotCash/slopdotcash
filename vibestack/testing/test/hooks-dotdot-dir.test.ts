import { describe, expect, it } from "vitest";
import { insideDir } from "../../skill-links.ts";

describe("insideDir", () => {
  it("a hooks directory under a ..foo directory is inside the git directory", () => {
    expect(insideDir("/repo/.git", "/repo/.git/..foo/hooks")).toBe(true);
    expect(insideDir("/repo/.git", "/repo/.git/hooks")).toBe(true);
    expect(insideDir("/repo/.git", "/repo/other/hooks")).toBe(false);
    expect(insideDir("/repo/.git", "/elsewhere/hooks")).toBe(false);
  });
});
