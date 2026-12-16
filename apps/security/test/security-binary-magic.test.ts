// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

describe("binaryMagic", () => {
  it('recognises 32-bit and fat64 Mach-O headers in either byte order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
    const machO = [
      [0xfe, 0xed, 0xfa, 0xce],
      [0xce, 0xfa, 0xed, 0xfe],
      [0xfe, 0xed, 0xfa, 0xcf],
      [0xcf, 0xfa, 0xed, 0xfe],
      [0xca, 0xfe, 0xba, 0xbe],
      [0xca, 0xfe, 0xba, 0xbf],
      [0xbe, 0xba, 0xfe, 0xca],
      [0xbf, 0xba, 0xfe, 0xca],
    ];
    expect(machO.map((bytes) => binaryMagic(new Uint8Array(bytes)))).toEqual(machO.map(() => true));
    expect(binaryMagic(new Uint8Array([0x68, 0x65, 0x6c, 0x6c]))).toBe(false);
    expect(binaryMagic(new Uint8Array([0xfe, 0xed, 0xfa]))).toBe(false);
  });
});
