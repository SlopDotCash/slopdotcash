// spec/backend/sponsorProgrammes.md, "Story: Reallocate or refund unspent funds when a project falls out of rotation"
import { describe, expect, it } from "vitest";
import { refreshedIntentAmount } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor controls intent amount refresh", () => {
  it("follows the available balance while the amount is still the untouched default", () => {
    expect(refreshedIntentAmount("5000", "5000000000", "7500000000")).toBe("7500");
    expect(refreshedIntentAmount("0", "0", "250000000")).toBe("250");
  });

  it("keeps a typed intent amount when a sibling action changes the balance", () => {
    expect(refreshedIntentAmount("1234.5", "5000000000", "7500000000")).toBe("1234.5");
    expect(refreshedIntentAmount("", "5000000000", "0")).toBe("");
  });
});
