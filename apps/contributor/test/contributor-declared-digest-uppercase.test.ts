import { describe, expect, it } from "vitest";
import { declaredDigest } from "../src/runs/validation.ts";
describe("declared digest uppercase", () => {
  it("an uppercase declared digest reads as the same digest", () => {
    const hex = "ab".repeat(32);
    expect(declaredDigest(`sha-256=${hex.toUpperCase()}`)).toBe(hex);
    expect(declaredDigest(`sha-256=${hex}`)).toBe(hex);
    expect(declaredDigest("sha-256=xyz")).toBeUndefined();
  });
});
