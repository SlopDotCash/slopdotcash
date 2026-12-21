// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

describe("review identity reading", () => {
  it("names the same pull request with or without leading zeros", () => {
    const identity = (url: string) => reviewIdentityOf(url, () => undefined);
    expect(identity("https://github.com/alpha/one/pull/0012#pullrequestreview-34")).toBe("alpha/one/pull/12");
    expect(identity("https://github.com/alpha/one/pull/12#pullrequestreview-34")).toBe("alpha/one/pull/12");
    expect(identity("https://github.com/alpha/one/pull/000#pullrequestreview-34")).toBeUndefined();
    expect(identity("https://github.com/alpha/one/pull/0#pullrequestreview-34")).toBeUndefined();
  });
});
