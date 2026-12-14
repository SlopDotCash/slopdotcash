// spec/security/intake.md, "A report body holds between 1 and 262,144 bytes and any other size creates nothing"
import { describe, expect, it } from "vitest";
import { isHighSurrogate, isLowSurrogate, isNameCode, isNameStart, isTrimmedSpace } from "../src/client/proof.ts";

describe("proof character codes", () => {
  it("classifies no proof character by a code naming no character", () => {
    expect(isNameStart(48.5)).toBe(false);
    expect(isNameCode(97.5)).toBe(false);
    expect(isTrimmedSpace(8192.5)).toBe(false);
    expect(isHighSurrogate(55296.5)).toBe(false);
    expect(isLowSurrogate(56320.5)).toBe(false);
    expect(isNameStart(48)).toBe(true);
    expect(isTrimmedSpace(8192)).toBe(true);
    expect(isHighSurrogate(55296)).toBe(true);
  });
});
