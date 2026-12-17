// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

describe('scanner binary magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("reads every Mach-O magic spelling as binary", () => {
    expect(binaryMagic(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xfe, 0xed, 0xfa, 0xcf]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xce, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xfe, 0xed, 0xfa, 0xce]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xca, 0xfe, 0xba, 0xbe]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xbe, 0xba, 0xfe, 0xca]))).toBe(true);
    expect(binaryMagic(new Uint8Array([0xce, 0xfa, 0xed]))).toBe(false);
    expect(binaryMagic(new TextEncoder().encode("plain text"))).toBe(false);
  });
});
