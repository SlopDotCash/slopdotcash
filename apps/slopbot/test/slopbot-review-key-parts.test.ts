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

describe("reviewKeyPreimage part boundaries", () => {
  it("separates a part containing the separator from two parts", () => {
    expect(reviewKeyPreimage({ ...base, sortedQualityIds: ["a|b"] })).not.toBe(
      reviewKeyPreimage({ ...base, sortedQualityIds: ["a", "b"] }),
    );
  });

  it("separates quality, evidence and security sections", () => {
    expect(reviewKeyPreimage({ ...base, sortedQualityIds: ["a"], evidenceParts: ["b"] })).not.toBe(
      reviewKeyPreimage({ ...base, sortedQualityIds: ["a", "b"] }),
    );
    expect(reviewKeyPreimage({ ...base, sortedQualityIds: ["security-review"] })).not.toBe(
      reviewKeyPreimage({ ...base, securityOnly: true }),
    );
  });

  it("is stable for the same input", () => {
    expect(reviewKeyPreimage(base)).toBe(reviewKeyPreimage({ ...base }));
  });
});
