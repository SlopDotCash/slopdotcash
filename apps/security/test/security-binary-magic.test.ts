// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";
import { opaqueArtifact } from "../src/scanner/inspect/surfaces.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

describe('scanner binary magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("recognises every Mach-O magic, not only the 64-bit and fat forms", () => {
    // MH_MAGIC_64 / MH_CIGAM_64 and FAT_MAGIC (also the Java class magic).
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xcf))).toBe(true);
    expect(binaryMagic(bytes(0xcf, 0xfa, 0xed, 0xfe))).toBe(true);
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbe))).toBe(true);
    // MH_MAGIC / MH_CIGAM (32-bit), FAT_CIGAM, and FAT_MAGIC_64 / FAT_CIGAM_64.
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xce))).toBe(true);
    expect(binaryMagic(bytes(0xce, 0xfa, 0xed, 0xfe))).toBe(true);
    expect(binaryMagic(bytes(0xbe, 0xba, 0xfe, 0xca))).toBe(true);
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbf))).toBe(true);
    expect(binaryMagic(bytes(0xbf, 0xba, 0xfe, 0xca))).toBe(true);
  });

  it("quarantines an extensionless Mach-O binary as an opaque artifact", () => {
    expect(opaqueArtifact("tool", bytes(0xfe, 0xed, 0xfa, 0xce, 0x00))).toBe(true);
    expect(opaqueArtifact("tool", bytes(0xbf, 0xba, 0xfe, 0xca, 0x00))).toBe(true);
  });

  it("still refuses text and near-miss prefixes", () => {
    expect(binaryMagic(new TextEncoder().encode("hello"))).toBe(false);
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xcd))).toBe(false);
    expect(binaryMagic(bytes(0xfe))).toBe(false);
  });
});
