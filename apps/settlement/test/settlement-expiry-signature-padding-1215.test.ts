// spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it"
import { describe, expect, it } from "vitest";
import { containsExpirySignature } from "../src/kernels/expiryCoverage.ts";

describe("expiry signature spelling reading", () => {
  it("finds a signature recorded padded, and a padded lookup", () => {
    expect(containsExpirySignature(["sigA", "sigB"], "sigB")).toBe(true);
    expect(containsExpirySignature([" sigA ", "sigB"], "sigA")).toBe(true);
    expect(containsExpirySignature(["sigA"], " sigA ")).toBe(true);
    expect(containsExpirySignature(["sigA"], "sigC")).toBe(false);
    expect(containsExpirySignature([""], "")).toBe(false);
    expect(containsExpirySignature([], "sigA")).toBe(false);
  });
});
