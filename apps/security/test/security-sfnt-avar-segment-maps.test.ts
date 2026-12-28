// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an avar version 1 table at
// 56. The avar header is 8 bytes (major, minor, reserved, axisCount); each
// axis then carries a uint16 positionMapCount and that many 4-byte
// from/to coordinate pairs.
const font = (avarLength: number, axes: readonly number[] = [], version = 1): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(avarLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "avar");
  view.setUint32(36, 56);
  view.setUint32(40, avarLength);
  if (avarLength >= 2) view.setUint16(56, version);
  if (avarLength >= 8) view.setUint16(62, axes.length);
  let cursor = 64;
  for (const count of axes) {
    if (cursor + 2 <= 56 + avarLength) view.setUint16(cursor, count);
    cursor += 2 + 4 * count;
  }
  return bytes;
};

describe('scanner sfnt avar segment maps (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every avar version 1 segment map fits the table", () => {
    expect(wellFormedImage("a.ttf", font(8))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(18, [2]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22, [1, 1]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(6))).toBeNull();
    // Truncated below the 8-byte header: rejected whatever the version bytes say.
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [], 2))).toBeNull();
    // A full-header version 2 table keeps its own layout and is not walked as v1.
    expect(wellFormedImage("a.ttf", font(8, [], 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, [0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, [3]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, [1, 1]))).toBeNull();
  });
});
