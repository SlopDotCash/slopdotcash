// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

describe("review identity spelling reading", () => {
  it("reads a zero-prefixed pull number as that pull request", () => {
    const id = (ownerRepo: string) => ownerRepo === "Owner/Repo" ? "repo-1" : undefined;
    expect(reviewIdentityOf("https://github.com/Owner/Repo/pull/7#pullrequestreview-11", id)).toBe("repo-1/pull/7");
    expect(reviewIdentityOf("https://github.com/Owner/Repo/pull/007#pullrequestreview-11", id)).toBe("repo-1/pull/7");
    expect(reviewIdentityOf("https://github.com/Owner/Repo/pull/000#pullrequestreview-11", id)).toBeUndefined();
    expect(reviewIdentityOf("https://github.com/Owner/Repo/pull/7#discussion_r11", id)).toBe("repo-1/pull/7");
    expect(reviewIdentityOf("https://example.com/Owner/Repo/pull/007#pullrequestreview-11", id)).toBeUndefined();
  });
});
