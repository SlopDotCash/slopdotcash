// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { isGitHubLogin } from "../src/prizes/record.ts";

describe("isGitHubLogin", () => {
  it("accepts logins GitHub can issue", () => {
    for (const name of ["lalalune", "drew-dot-com", "a", "a1-b2", "a".repeat(39)]) {
      expect(isGitHubLogin(name)).toBe(true);
    }
  });

  it("refuses a login ending in a hyphen or doubling one", () => {
    for (const name of ["someone-", "some--one", "a-b-", "-someone", "a".repeat(40)]) {
      expect(isGitHubLogin(name)).toBe(false);
    }
  });
});
