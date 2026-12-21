// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { publishedTerms, termsOf } from "../src/wallets/fee/feeCalls.ts";

describe("fee terms network recording spelling", () => {
  it("finds the terms for a padded or differently-cased network", () => {
    const [ordinary] = publishedTerms.networks;
    expect(ordinary).toBeDefined();
    const network = ordinary?.network ?? "";
    expect(termsOf(publishedTerms, ` ${network.toUpperCase()} `)).toBe(ordinary);
    expect(termsOf(publishedTerms, network)).toBe(ordinary);
  });

  it("still finds no terms for an unrecognized or blank network", () => {
    expect(termsOf(publishedTerms, "nowhere")).toBeUndefined();
    expect(termsOf(publishedTerms, "   ")).toBeUndefined();
  });
});
