// spec/slopbot/reviewLease.md, "An expired claim can be replaced and cannot finalize while waiting for takeover"
import { describe, expect, it } from "vitest";
import { joinedParts } from "../src/context/reviewKey.ts";

describe("review key part joining", () => {
  it("does not let a pipe inside one part forge the boundary between two parts", () => {
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
    expect(joinedParts(["a\\|b"])).not.toBe(joinedParts(["a\\", "b"]));
  });

  it("joins plain parts exactly as before", () => {
    expect(joinedParts(["visible-review-v1", "abc", "def"])).toBe("visible-review-v1|abc|def");
    expect(joinedParts(["abc"])).toBe("abc");
  });
});
