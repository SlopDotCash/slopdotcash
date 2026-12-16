import { describe, expect, it } from "vitest";
import { matchesCommitSha } from "../../alchemy.ts";

describe("matchesCommitSha", () => {
  it("a commit SHA with non-hex trailing text does not match", () => {
    expect(matchesCommitSha("abcdef1234567garbage", "abcdef1")).toBe(false);
    expect(matchesCommitSha("abcdef1234567", "abcdef1")).toBe(true);
    expect(matchesCommitSha("abcdef1", "abcdef1234567")).toBe(true);
    expect(matchesCommitSha("abcdef1234567", "1234567")).toBe(false);
  });
});
