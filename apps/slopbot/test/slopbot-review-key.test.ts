// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { joinedParts, reviewKeyPreimage, type ReviewKeyInput } from "../src/context/reviewKey.ts";

const base: ReviewKeyInput = {
  itemNode: "node-1",
  revision: "abc123",
  policyDigest: "policy",
  itemDigest: "item",
  verifierKey: "verifier",
  sortedQualityIds: [],
  evidenceParts: [],
  securityOnly: false,
};

describe("review key preimage", () => {
  it("does not let a quality id named like the security part stand in for a security-only review", () => {
    const named = reviewKeyPreimage({ ...base, sortedQualityIds: ["security-review"] });
    const securityOnly = reviewKeyPreimage({ ...base, securityOnly: true });
    expect(named).not.toBe(securityOnly);
  });

  it("keeps part boundaries a separator inside a part would blur", () => {
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
    expect(joinedParts(["a", "b"])).not.toBe(joinedParts(["a|b"]));
    const evidence = reviewKeyPreimage({ ...base, evidenceParts: ["submission-evidence-v1", "on"] });
    const quality = reviewKeyPreimage({ ...base, sortedQualityIds: ["submission-evidence-v1", "on"] });
    expect(evidence).not.toBe(quality);
    const split = reviewKeyPreimage({ ...base, sortedQualityIds: ["ab", "c"] });
    const joined = reviewKeyPreimage({ ...base, sortedQualityIds: ["a", "bc"] });
    expect(split).not.toBe(joined);
  });

  it("still separates reviews that differ in any bound field", () => {
    expect(reviewKeyPreimage(base)).not.toBe(reviewKeyPreimage({ ...base, revision: "def456" }));
    expect(reviewKeyPreimage(base)).toBe(reviewKeyPreimage({ ...base }));
  });
});
