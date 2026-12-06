// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { expect, test } from "vitest";
import { reviewIdentityOf } from "../src/kernels/acceptedWork.ts";

test("review identity canonicalizes percent-encoded owner names", () => {
  const plain = "https://github.com/SlopDotCash/slopdotcash/pull/12#pullrequestreview-3";
  const encoded = "https://github.com/%53lopDotCash/slopdotcash/pull/12#pullrequestreview-3";
  expect(reviewIdentityOf(plain, () => undefined)).toBe("slopdotcash/slopdotcash/pull/12");
  expect(reviewIdentityOf(encoded, () => undefined)).toBe("slopdotcash/slopdotcash/pull/12");
  expect(reviewIdentityOf("https://github.com/a%2Fb/c/pull/12#pullrequestreview-3", () => undefined)).toBeUndefined();
  expect(reviewIdentityOf("https://github.com/%zz/slopdotcash/pull/12#pullrequestreview-3", () => undefined)).toBeUndefined();
});
