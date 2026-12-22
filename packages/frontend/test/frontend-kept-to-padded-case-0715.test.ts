// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { keptToOf, type FeeTerms, type WayKind } from "../src/wallets/fee/feeCalls.ts";

const terms: FeeTerms = { networks: [], feeWallet: "0xfee", burn: "0xburn" };

describe("kept-to kind recording spelling", () => {
  it("keeps a padded or capitalised slop kind to the burn address", () => {
    expect(keptToOf(terms, " SLOP " as unknown as WayKind)).toBe("0xburn");
    expect(keptToOf(terms, "Slop" as unknown as WayKind)).toBe("0xburn");
    expect(keptToOf(terms, "slop")).toBe("0xburn");
  });

  it("still keeps a stable kind to the fee wallet", () => {
    expect(keptToOf(terms, " stable " as unknown as WayKind)).toBe("0xfee");
    expect(keptToOf(terms, "stable")).toBe("0xfee");
  });
});
