// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

describe("review identity owner and repository names", () => {
  it("accepts a real GitHub review address", () => {
    expect(reviewIdentityOf("https://github.com/octocat/hello-world/pull/1#pullrequestreview-2", () => undefined)).toBe("octocat/hello-world/pull/1");
    expect(reviewIdentityOf("https://github.com/octo-cat/hello_world.js/pull/1#discussion_r2", () => undefined)).toBe("octo-cat/hello_world.js/pull/1");
  });
  it("refuses an owner GitHub cannot have", () => {
    for (const owner of ["-bad-", "o--wner", "a".repeat(40), "bad_name", "bad.name"]) {
      expect(reviewIdentityOf(`https://github.com/${owner}/repo/pull/1#discussion_r2`, () => undefined)).toBeUndefined();
    }
  });
});
