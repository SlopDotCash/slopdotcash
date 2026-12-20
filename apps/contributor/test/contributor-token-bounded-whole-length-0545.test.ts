// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { tokenBounded } from "../src/session/bearer.ts";

describe("bounded token length", () => {
  it("accepts a whole length up to the cap", () => {
    expect(tokenBounded(0)).toBe(true);
    expect(tokenBounded(4143)).toBe(true);
  });
  it("refuses a negative, fractional or over-cap length", () => {
    expect(tokenBounded(-1)).toBe(false);
    expect(tokenBounded(4142.5)).toBe(false);
    expect(tokenBounded(4144)).toBe(false);
  });
});
