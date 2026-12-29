// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { isGitHubLogin } from "../src/prizes/record.ts";

describe("a prize login is a GitHub login", () => {
  it("accepts logins ending in a letter or digit", () => {
    expect(isGitHubLogin("alice")).toBe(true);
    expect(isGitHubLogin("acme-org")).toBe(true);
    expect(isGitHubLogin("a")).toBe(true);
  });

  it("rejects a login ending in a hyphen, which no GitHub account can have", () => {
    expect(isGitHubLogin("alice-")).toBe(false);
    expect(isGitHubLogin("a-")).toBe(false);
  });
});
