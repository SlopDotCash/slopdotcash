// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";
import { opaqueArtifact } from "../src/scanner/inspect/surfaces.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

describe('scanner binary magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("recognises every Mach-O magic, not only the 64-bit and fat forms", () => {
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xcf))).toBe(true);
    expect(binaryMagic(bytes(0xcf, 0xfa, 0xed, 0xfe))).toBe(true);
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbe))).toBe(true);
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xce))).toBe(true);
    expect(binaryMagic(bytes(0xce, 0xfa, 0xed, 0xfe))).toBe(true);
    expect(binaryMagic(bytes(0xbe, 0xba, 0xfe, 0xca))).toBe(true);
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbf))).toBe(true);
    expect(binaryMagic(bytes(0xbf, 0xba, 0xfe, 0xca))).toBe(true);
  });

  it("quarantines an extensionless Mach-O binary as an opaque artifact", () => {
    expect(opaqueArtifact("tool", bytes(0xfe, 0xed, 0xfa, 0xce, 0x00))).toBe(true);
    expect(opaqueArtifact("tool", bytes(0xce, 0xfa, 0xed, 0xfe, 0x00))).toBe(true);
    expect(opaqueArtifact("tool", bytes(0xbe, 0xba, 0xfe, 0xca, 0x00))).toBe(true);
    expect(opaqueArtifact("tool", bytes(0xca, 0xfe, 0xba, 0xbf, 0x00))).toBe(true);
    expect(opaqueArtifact("tool", bytes(0xbf, 0xba, 0xfe, 0xca, 0x00))).toBe(true);
  });

  it("pins truncated Mach-O prefixes: only the two-byte MZ magic is decided short", () => {
    expect(binaryMagic(bytes(0xfe, 0xed))).toBe(false);
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa))).toBe(false);
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba))).toBe(false);
    expect(binaryMagic(bytes(0x4d, 0x5a))).toBe(true);
  });

  it("still refuses text and near-miss prefixes", () => {
    expect(binaryMagic(new TextEncoder().encode("hello"))).toBe(false);
    expect(binaryMagic(bytes(0xfe, 0xed, 0xfa, 0xcd))).toBe(false);
    expect(binaryMagic(bytes(0xfe))).toBe(false);
    // Adjacency boundary: fat (CA FE BA BE) and fat64 (CA FE BA BF) are
    // recognised, the neighbouring last byte is not.
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbd))).toBe(false);
    expect(binaryMagic(bytes(0xbf, 0xba, 0xfe, 0xcb))).toBe(false);
  });

  it("recognises a buffer that is exactly a four-byte magic, with no payload", () => {
    // Magic-only check: no minimum-size/payload requirement is implied.
    expect(binaryMagic(bytes(0xca, 0xfe, 0xba, 0xbf))).toBe(true);
    expect(binaryMagic(bytes(0x7f, 0x45, 0x4c, 0x46))).toBe(true);
    expect(binaryMagic(bytes(0x00, 0x61, 0x73, 0x6d))).toBe(true);
  });
});
