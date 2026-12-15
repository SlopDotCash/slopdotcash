// spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { describe, expect, it } from "vitest";
import { partsShaped } from "../src/session/bearer.ts";

describe("parts shaped whole", () => {
  it("a fractional part length is not shaped", () => {
    expect(partsShaped(1.5, 43)).toBe(false);
    expect(partsShaped(4096.5, 43)).toBe(false);
  });
  it("whole lengths still shape", () => {
    expect(partsShaped(1, 43)).toBe(true);
    expect(partsShaped(4096, 43)).toBe(true);
    expect(partsShaped(0, 43)).toBe(false);
    expect(partsShaped(10, 42)).toBe(false);
  });
});
