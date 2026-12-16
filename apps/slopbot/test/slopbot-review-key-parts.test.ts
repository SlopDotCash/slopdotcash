import { describe, expect, it } from "vitest";
import { joinedParts } from "../src/context/reviewKey.ts";

describe("review key parts", () => {
  it("parts containing the separator do not collide with a different split", () => {
    expect(joinedParts(["a|b", "c"])).not.toBe(joinedParts(["a", "b|c"]));
    expect(joinedParts(["a", ""])).not.toBe(joinedParts(["a"]));
  });
});
