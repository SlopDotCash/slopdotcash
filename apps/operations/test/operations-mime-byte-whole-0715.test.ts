import { describe, expect, it } from "vitest";
import { isByte } from "../src/notify/mime.ts";

describe("mime bytes", () => {
  it("accepts only whole bytes", () => {
    expect(isByte(0)).toBe(true);
    expect(isByte(255)).toBe(true);
    expect(isByte(1.5)).toBe(false);
    expect(isByte(256)).toBe(false);
    expect(isByte(-1)).toBe(false);
    expect(isByte(Number.NaN)).toBe(false);
  });
});
