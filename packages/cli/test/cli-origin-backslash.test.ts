import { describe, expect, it } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";

describe("normalizeOrigin", () => {
  it("refuses backslash and control spellings", () => {
    expect(normalizeOrigin("https:\\\\slop.cash")).toBeUndefined();
    expect(normalizeOrigin("https://slop.cash\t")).toBe("https://slop.cash");
    expect(normalizeOrigin("https://slop\u0009.cash")).toBeUndefined();
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
  });
});
