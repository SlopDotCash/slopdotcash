import { expect, it } from "vitest";
import { feeRoute } from "../src/screens/fee/record.ts";

it('reads a fee route naming a GitHub owner (spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms")', () => {
  expect(feeRoute("slop-dot-cash", "tool", "12")).toEqual({ owner: "slop-dot-cash", repo: "tool", number: 12 });
});

it('refuses a fee route whose owner is not a GitHub login (spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms")', () => {
  expect(feeRoute("owner-", "tool", "12")).toBeUndefined();
  expect(feeRoute("own--er", "tool", "12")).toBeUndefined();
});
