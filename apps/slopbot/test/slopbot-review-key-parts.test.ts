// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { joinedParts, reviewKeyPreimage } from "../src/context/reviewKey.ts";

const input = {
  itemNode: "node",
  revision: "rev",
  policyDigest: "policy",
  itemDigest: "item",
  verifierKey: "verifier",
  sortedQualityIds: [] as string[],
  evidenceParts: [] as string[],
  securityOnly: false,
};

describe("review key preimage", () => {
  it("a part containing the separator cannot collide with a different split", () => {
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
    expect(reviewKeyPreimage({ ...input, itemNode: "a|b", revision: "c" })).not.toBe(
      reviewKeyPreimage({ ...input, itemNode: "a", revision: "b|c" }),
    );
    expect(joinedParts(["a", "b"])).toBe("1:a|1:b");
  });
});
