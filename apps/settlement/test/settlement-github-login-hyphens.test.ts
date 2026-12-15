// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { isGitHubLogin } from "../src/prizes/record.ts";

describe("isGitHubLogin hyphens", () => {
  it("refuses a login ending in a hyphen or carrying two in a row", () => {
    expect(isGitHubLogin("octo-")).toBe(false);
    expect(isGitHubLogin("octo--cat")).toBe(false);
    expect(isGitHubLogin("-octo")).toBe(false);
  });

  it("keeps ordinary logins, including single inner hyphens, as before", () => {
    expect(isGitHubLogin("octocat")).toBe(true);
    expect(isGitHubLogin("octo-cat")).toBe(true);
    expect(isGitHubLogin("a")).toBe(true);
    expect(isGitHubLogin("a".repeat(39))).toBe(true);
    expect(isGitHubLogin("a".repeat(40))).toBe(false);
    expect(isGitHubLogin("octo_cat")).toBe(false);
  });
});
