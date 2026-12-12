// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { reviewKeyPreimage } from "../src/context/reviewKey.ts";

describe("review key preimage", () => {
  it('keeps part boundaries unambiguous (spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover")', () => {
    const base = {
      itemNode: "node",
      revision: "rev",
      policyDigest: "policy",
      itemDigest: "item",
      verifierKey: "verifier",
      sortedQualityIds: [],
      evidenceParts: [],
      securityOnly: false,
    };
    expect(reviewKeyPreimage(base)).toBe("visible-review-v1|node|rev|policy|item|verifier");
    expect(reviewKeyPreimage({ ...base, itemNode: "a|b", revision: "c" })).not.toBe(
      reviewKeyPreimage({ ...base, itemNode: "a", revision: "b|c" }),
    );
    expect(reviewKeyPreimage({ ...base, itemNode: "a\\|b", revision: "c" })).not.toBe(
      reviewKeyPreimage({ ...base, itemNode: "a|b", revision: "c" }),
    );
    expect(reviewKeyPreimage({ ...base, sortedQualityIds: ["q|1"] })).not.toBe(
      reviewKeyPreimage({ ...base, sortedQualityIds: ["q", "1"] }),
    );
  });
});
