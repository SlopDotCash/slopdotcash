import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

const repositoryId = (ownerRepo: string) => (ownerRepo.toLowerCase() === "slopdotcash/slopdotcash" ? "slopdotcash/slopdotcash" : undefined);

describe("reviewIdentityOf", () => {
  it('gives percent-encoded and plain spellings of one review the same identity (spec/points/journal.md, "Story: Preserve accepted work and correct unpaid attribution")', () => {
    const plain = reviewIdentityOf("https://github.com/SlopDotCash/slopdotcash/pull/12#pullrequestreview-34", repositoryId);
    expect(plain).toBe("slopdotcash/slopdotcash/pull/12");
    expect(reviewIdentityOf("https://github.com/%73lopdotcash/slopdotcash/pull/12#discussion_r56", repositoryId)).toBe(plain);
    expect(reviewIdentityOf("https://github.com/slopdotcash%2Fevil/slopdotcash/pull/12#pullrequestreview-34", repositoryId)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/slop%zz/slopdotcash/pull/12#pullrequestreview-34", repositoryId)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/SlopDotCash/slopdotcash/pull/12#PULLREQUESTREVIEW-34", repositoryId)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/SlopDotCash/slopdotcash/pull/12#Discussion_R56", repositoryId)).toBeUndefined();
  });
});
