// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { joinedParts } from "../src/context/reviewKey.ts";

describe("review key part joining", () => {
  it("keeps part boundaries when a part contains the separator", () => {
    expect(joinedParts(["a|b", "c"])).toBe("3:a|b|1:c");
    expect(joinedParts(["a", "b|c"])).toBe("1:a|3:b|c");
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
  });

  it("still names every ordinary part in order", () => {
    expect(joinedParts(["visible-review-v1", "node", "rev"])).toBe("17:visible-review-v1|4:node|3:rev");
  });
});
