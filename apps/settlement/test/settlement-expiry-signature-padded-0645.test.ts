//@ backend dafny
import { describe, expect, it } from "vitest";
import { containsExpirySignature } from "../src/kernels/expiryCoverage.ts";

describe("expiry signatures", () => {
  it("matches a padded signature and never a blank id", () => {
    expect(containsExpirySignature([" abc "], "abc")).toBe(true);
    expect(containsExpirySignature(["abc"], " abc ")).toBe(true);
    expect(containsExpirySignature([""], "")).toBe(false);
    expect(containsExpirySignature(["abc"], "def")).toBe(false);
  });
});
