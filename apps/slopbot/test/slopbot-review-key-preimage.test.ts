// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { reviewKeyPreimage, type ReviewKeyInput } from "../src/context/reviewKey.ts";

const base: ReviewKeyInput = {
  itemNode: "node",
  revision: "rev",
  policyDigest: "policy",
  itemDigest: "item",
  verifierKey: "verifier",
  sortedQualityIds: [],
  evidenceParts: [],
  securityOnly: false,
};

describe("review key preimage", () => {
  it("does not let a separator inside a part collide with two parts", () => {
    expect(reviewKeyPreimage({ ...base, sortedQualityIds: ["a|b"] })).not.toBe(
      reviewKeyPreimage({ ...base, sortedQualityIds: ["a", "b"] }),
    );
    expect(reviewKeyPreimage({ ...base, itemNode: "node|rev", revision: "x" })).not.toBe(
      reviewKeyPreimage({ ...base, itemNode: "node", revision: "rev|x" }),
    );
  });

  it("keeps the evidence and security-only boundaries distinct", () => {
    expect(reviewKeyPreimage({ ...base, evidenceParts: ["security-review"] })).not.toBe(
      reviewKeyPreimage({ ...base, securityOnly: true }),
    );
    expect(reviewKeyPreimage(base)).toBe(reviewKeyPreimage({ ...base }));
  });
});
