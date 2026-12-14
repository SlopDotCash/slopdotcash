// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

describe("binary magic", () => {
  it("recognises the remaining Mach-O magics", () => {
    expect(binaryMagic(new Uint8Array([0xfe, 0xed, 0xfa, 0xce]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xce, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xca, 0xfe, 0xba, 0xbf]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toBe(false);
  });
});
