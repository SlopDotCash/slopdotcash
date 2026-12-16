import { describe, expect, it } from "vitest";
import { isCreditEligibleCommitAuthor } from "../src/kernels/scoring/lines.ts";
describe("commit author", () => {
  it("an unknown kind or blank author earns no credit", () => {
    expect(isCreditEligibleCommitAuthor({ id: "U_1", kind: "Organization" })).toBe(false);
    expect(isCreditEligibleCommitAuthor({ id: "U_1", kind: "Mannequin" })).toBe(false);
    expect(isCreditEligibleCommitAuthor({ id: " ", kind: "User" })).toBe(false);
  });
  it("a named user still earns credit", () => {
    expect(isCreditEligibleCommitAuthor({ id: "U_1", kind: "User" })).toBe(true);
    expect(isCreditEligibleCommitAuthor({ id: "U_1", kind: "Bot" })).toBe(false);
    expect(isCreditEligibleCommitAuthor(null)).toBe(false);
  });
});
