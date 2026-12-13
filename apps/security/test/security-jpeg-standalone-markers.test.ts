// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

const frame = Uint8Array.from([
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xb4, 0x01, 0x40,
  0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
]);
const scanHeader = Uint8Array.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);

function jpeg(beforeFrame: ReadonlyArray<Uint8Array>, scan: Uint8Array = new Uint8Array(300).fill(0x11)): Uint8Array {
  return concatBytes([Uint8Array.from([0xff, 0xd8]), ...beforeFrame, frame, scanHeader, scan, Uint8Array.from([0xff, 0xd9])]);
}

const secondSoi = Uint8Array.from([0xff, 0xd8]);
const restart = Uint8Array.from([0xff, 0xd0]);
const scanWithRestart = concatBytes([new Uint8Array(150).fill(0x11), restart, new Uint8Array(150).fill(0x11)]);

describe('JPEG standalone markers (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("refuses a second SOI or a restart marker outside the scan, and keeps a restart inside the scan", () => {
    expect(wellFormedImage("evidence.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("evidence.jpg", jpeg([], scanWithRestart))).toBe("jpeg");
    expect(wellFormedImage("evidence.jpg", jpeg([secondSoi]))).toBeNull();
    expect(wellFormedImage("evidence.jpg", jpeg([restart]))).toBeNull();
    expect(wellFormedImage("evidence.jpg", jpeg([Uint8Array.from([0xff, 0xd7])]))).toBeNull();
    // FF 00 is byte stuffing, only legal inside the entropy-coded scan.
    expect(wellFormedImage("evidence.jpg", jpeg([Uint8Array.from([0xff, 0x00, 0x00, 0x02])]))).toBeNull();
    // TEM (FF 01) is a standalone marker with no length field.
    expect(wellFormedImage("evidence.jpg", jpeg([Uint8Array.from([0xff, 0x01])]))).toBe("jpeg");
  });
});
