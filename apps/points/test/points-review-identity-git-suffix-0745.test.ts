// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

const noRegistry = () => undefined;

describe("review identity repository spelling", () => {
  it("reads the .git repository name as the same pull request", () => {
    const plain = reviewIdentityOf("https://github.com/Owner/Repo/pull/42#pullrequestreview-7", noRegistry);
    expect(plain).toBe("owner/repo/pull/42");
    expect(reviewIdentityOf("https://github.com/Owner/Repo.git/pull/42#pullrequestreview-7", noRegistry)).toBe(plain);
    expect(reviewIdentityOf("https://github.com/Owner/Repo.GIT/pull/42#discussion_r7", noRegistry)).toBe(plain);
  });

  it("refuses a dot segment or a bare .git repository", () => {
    expect(reviewIdentityOf("https://github.com/%2e%2e/Repo/pull/42#pullrequestreview-7", noRegistry)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/Owner/%2e/pull/42#pullrequestreview-7", noRegistry)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/Owner/.git/pull/42#pullrequestreview-7", noRegistry)).toBeUndefined();
  });
});
