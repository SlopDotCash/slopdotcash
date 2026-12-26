// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { validRepositoryPath } from "../src/flows/projects/proposal.ts";

describe("proposal repository owner", () => {
  it("refuses an owner that cannot be a GitHub login", () => {
    expect(validRepositoryPath("my.org/repo")).toBe(false);
    expect(validRepositoryPath("my_org/repo")).toBe(false);
    expect(validRepositoryPath("-org/repo")).toBe(false);
    expect(validRepositoryPath("org-/repo")).toBe(false);
    expect(validRepositoryPath(".../repo")).toBe(false);
  });

  it("keeps login-shaped owners and dotted repository names", () => {
    expect(validRepositoryPath("slop/tool")).toBe(true);
    expect(validRepositoryPath("my-org/my.repo_v2")).toBe(true);
    expect(validRepositoryPath(`${"a".repeat(100)}/${"b".repeat(100)}`)).toBe(true);
  });
});
