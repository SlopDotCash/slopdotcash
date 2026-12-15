import { describe, expect, it } from "vitest";
import { safePath } from "../tree.ts";

describe("safePath", () => {
  it("refuses a .git directory in any letter case", () => {
    expect(safePath(".GIT/config")).toBe(false);
    expect(safePath("a/.Git/hooks/pre-commit")).toBe(false);
    expect(safePath(".git/config")).toBe(false);
    expect(safePath(".git./config")).toBe(false);
    expect(safePath(".git /config")).toBe(false);
    expect(safePath("a/.GIT. /hooks/pre-commit")).toBe(false);
    expect(safePath(".. /config")).toBe(false);
  });
  it("still allows ordinary paths", () => {
    expect(safePath("src/.github/workflows/ci.yml")).toBe(true);
    expect(safePath("src/git/config.ts")).toBe(true);
  });
});
