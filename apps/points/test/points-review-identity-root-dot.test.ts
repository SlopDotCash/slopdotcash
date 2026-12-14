// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { assert, describe, it } from "@effect/vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

describe("reviewIdentityOf", () => {
  it(`reads a root-dot GitHub host as the same review (spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit")`, () => {
    const identity = (url: string) => reviewIdentityOf(url, () => undefined);
    assert.deepStrictEqual(
      {
        plain: identity("https://github.com/Owner/Repo/pull/1#pullrequestreview-2"),
        rootDot: identity("https://github.com./Owner/Repo/pull/1#pullrequestreview-2"),
        doubleDot: identity("https://github.com../Owner/Repo/pull/1#pullrequestreview-2"),
        otherHost: identity("https://example.com./Owner/Repo/pull/1#pullrequestreview-2"),
        lookalike: identity("https://github.com.evil.example/Owner/Repo/pull/1#pullrequestreview-2"),
      },
      {
        plain: "owner/repo/pull/1",
        rootDot: "owner/repo/pull/1",
        doubleDot: undefined,
        otherHost: undefined,
        lookalike: undefined,
      },
    );
  });
});
