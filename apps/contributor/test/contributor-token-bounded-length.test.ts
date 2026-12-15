// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { tokenBounded } from "../src/session/bearer.ts";

describe("token length bounds", () => {
  it("reads an impossible token length as unbounded", () => {
    expect(tokenBounded(-1)).toBe(false);
    expect(tokenBounded(100.5)).toBe(false);
    expect(tokenBounded(Number.NaN)).toBe(false);
  });
  it("still bounds whole token lengths", () => {
    expect(tokenBounded(0)).toBe(true);
    expect(tokenBounded(4143)).toBe(true);
    expect(tokenBounded(4144)).toBe(false);
  });
});
