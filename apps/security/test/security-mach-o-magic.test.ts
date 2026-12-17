// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { opaqueArtifact } from "../src/scanner/inspect/surfaces.ts";

describe('scanner Mach-O magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("quarantines a renamed Mach-O binary whatever its word size or byte order", () => {
    const magics = [
      [0xfe, 0xed, 0xfa, 0xce],
      [0xce, 0xfa, 0xed, 0xfe],
      [0xfe, 0xed, 0xfa, 0xcf],
      [0xcf, 0xfa, 0xed, 0xfe],
      [0xca, 0xfe, 0xba, 0xbe],
      [0xbe, 0xba, 0xfe, 0xca],
      [0xca, 0xfe, 0xba, 0xbf],
      [0xbf, 0xba, 0xfe, 0xca],
    ];
    for (const magic of magics) {
      expect(opaqueArtifact("tool", new Uint8Array([...magic, 0, 0, 0, 0]))).toBe(true);
    }
    expect(opaqueArtifact("tool", new Uint8Array([0xfe, 0xed, 0xfa, 0xcd, 0, 0, 0, 0]))).toBe(false);
  });
});
