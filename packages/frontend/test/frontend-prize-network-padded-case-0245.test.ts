// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { describe, expect, it } from "vitest";
import { prizeNetworks, prizeReviewed } from "../src/screens/prizes/gate.ts";

describe("prize network recorded padded or in another case", () => {
  it("is reviewed on its own network", () => {
    for (const network of prizeNetworks) {
      expect(prizeReviewed(` ${network.toUpperCase()} `)).toBe(prizeReviewed(network));
    }
  });

  it("is never reviewed for a blank or unknown network", () => {
    expect(prizeReviewed(" ")).toBe(false);
    expect(prizeReviewed("nowhere-mainnet")).toBe(false);
  });
});
