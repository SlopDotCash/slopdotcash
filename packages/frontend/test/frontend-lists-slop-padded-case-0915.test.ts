// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { listsSlop } from "../src/screens/fee/record.ts";

describe("listed SLOP recording spelling", () => {
  it("lists SLOP for a padded lower-case symbol the same as for an ordinary one", () => {
    expect(listsSlop({ due: [{ symbol: " slop " }] })).toBe(listsSlop({ due: [{ symbol: "SLOP" }] }));
    expect(listsSlop({ due: [{ symbol: "SLOP" }] })).toBe(true);
  });

  it("still lists no SLOP for a record due only in a stablecoin", () => {
    expect(listsSlop({ due: [{ symbol: " USDC " }] })).toBe(false);
  });
});
