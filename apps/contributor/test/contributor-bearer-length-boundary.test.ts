// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { claimsTimely, partsShaped, tokenBounded } from "../src/session/bearer.ts";

describe("bearer token shape", () => {
  it("keeps the stated length bounds", () => {
    expect(tokenBounded(4143)).toBe(true);
    expect(tokenBounded(4144)).toBe(false);
    expect(partsShaped(4096, 43)).toBe(true);
    expect(claimsTimely(1000, 1300, 1100, true)).toBe(true);
  });

  it("does not read an unmeasurable length or time as shaped", () => {
    expect(tokenBounded(-1)).toBe(false);
    expect(tokenBounded(100.5)).toBe(false);
    expect(partsShaped(1.5, 43)).toBe(false);
    expect(claimsTimely(1000.5, 1300.5, 1100, true)).toBe(false);
  });
});
