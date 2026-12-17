// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

describe('scanner binary magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("recognises 32-bit and fat64 Mach-O magics like the 64-bit and fat ones", () => {
    expect(binaryMagic(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xce, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xfe, 0xed, 0xfa, 0xce]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xca, 0xfe, 0xba, 0xbe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xca, 0xfe, 0xba, 0xbf]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0x68, 0x65, 0x6c, 0x6c]))).toBe(false);
    expect(binaryMagic(new Uint8Array([0xce, 0xfa, 0xed]))).toBe(false);
  });
});
