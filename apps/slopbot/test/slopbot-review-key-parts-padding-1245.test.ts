// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { evidenceKeyParts, reviewKeyPreimage } from "../src/context/reviewKey.ts";

describe("review key spelling reading", () => {
  it("keys a padded recorded part the same as the part itself", () => {
    expect(evidenceKeyParts(true, "on")).toEqual(["submission-evidence-v1", "on"]);
    expect(evidenceKeyParts(true, " on ")).toEqual(["submission-evidence-v1", "on"]);
    expect(evidenceKeyParts(false, " on ")).toEqual([]);
    const input = {
      itemNode: "node-1", revision: "rev-1", policyDigest: "pol-1",
      itemDigest: "item-1", verifierKey: "key-1",
      sortedQualityIds: ["q-1"], evidenceParts: ["submission-evidence-v1", "on"],
      securityOnly: false,
    };
    const padded = {
      ...input, itemNode: " node-1 ", revision: " rev-1 ",
      sortedQualityIds: [" q-1 "], evidenceParts: [" submission-evidence-v1 ", " on "],
    };
    expect(reviewKeyPreimage(padded)).toBe(reviewKeyPreimage(input));
    expect(reviewKeyPreimage({ ...input, securityOnly: true })).toContain("security-review");
  });
});
