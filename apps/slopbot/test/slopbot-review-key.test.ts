// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { type ReviewKeyInput, reviewKeyPreimage } from "../src/context/reviewKey.ts";

const base: ReviewKeyInput = {
  itemNode: "node",
  revision: "rev",
  policyDigest: "policy",
  itemDigest: "item",
  verifierKey: "verifier",
  sortedQualityIds: ["x"],
  evidenceParts: [],
  securityOnly: false,
};

describe("review key preimage", () => {
  it("keeps the quality and evidence lists apart", () => {
    const quality = reviewKeyPreimage({ ...base, sortedQualityIds: ["x", "submission-evidence-v1", "y"] });
    const evidence = reviewKeyPreimage({ ...base, evidenceParts: ["submission-evidence-v1", "y"] });
    expect(quality).not.toBe(evidence);
  });

  it("keeps a trailing quality id apart from the security-only marker", () => {
    const quality = reviewKeyPreimage({ ...base, sortedQualityIds: ["security-review"] });
    const security = reviewKeyPreimage({ ...base, sortedQualityIds: [], securityOnly: true });
    expect(quality).not.toBe(security);
  });

  it("keeps a part containing the separator apart from two parts", () => {
    const joined = reviewKeyPreimage({ ...base, itemNode: "a|3:rev", revision: "x" });
    const split = reviewKeyPreimage({ ...base, itemNode: "a", revision: "rev|x" });
    expect(joined).not.toBe(split);
  });
});
