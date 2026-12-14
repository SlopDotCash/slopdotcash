// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { joinedParts } from "../src/context/reviewKey.ts";

describe("review key parts", () => {
  it("keeps part boundaries distinct and joins no parts to empty text", () => {
    expect(joinedParts([])).toBe("");
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
    expect(joinedParts(["a%7Cb"])).not.toBe(joinedParts(["a|b"]));
    expect(joinedParts(["visible-review-v1", "node", "rev"])).toBe("visible-review-v1|node|rev");
  });
});
