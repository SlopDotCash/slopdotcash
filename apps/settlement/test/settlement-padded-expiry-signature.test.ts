import { describe, expect, it } from "vitest";
import { containsExpirySignature } from "../src/kernels/expiryCoverage.ts";
describe("padded expiry signature", () => {
  it("a padded expiry signature still names its transaction", () => {
    expect(containsExpirySignature(["sig-a", " sig-b "], "sig-b")).toBe(true);
    expect(containsExpirySignature(["sig-a"], " sig-a ")).toBe(true);
    expect(containsExpirySignature(["", "sig-a"], "  ")).toBe(false);
    expect(containsExpirySignature(["sig-a"], "sig-c")).toBe(false);
  });
});
