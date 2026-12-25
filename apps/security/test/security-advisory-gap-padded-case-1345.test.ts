import { describe, expect, it } from "vitest";
import { advisoryReviewGap, gapReason } from "../src/admission/result.ts";

describe("visibility gap spelling reading", () => {
  it("reads a padded or capitalised gap as that gap", () => {
    expect(advisoryReviewGap("astra:wallet-drainer:outside-revision")).toBe(true);
    expect(advisoryReviewGap(" Astra:Wallet-Drainer:Outside-Revision ")).toBe(true);
    expect(advisoryReviewGap("astra:wallet-drainer:inside-revision")).toBe(false);
    expect(gapReason(" ASTRA:Wallet-Drainer:Outside-Revision ")).toBeNull();
    expect(gapReason(" Opus:review incomplete")).toBe("incomplete-review");
    expect(gapReason("Local install helper not acquired")).toBe("unverified-execution");
    expect(gapReason("something else")).toBe("unread-content");
  });
});
