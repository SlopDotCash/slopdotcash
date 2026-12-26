// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// OpenType requires each table record's checkSum to equal the sum of the
// table as big-endian uint32 words, zero-padded to a multiple of four bytes,
// with the head checkSumAdjustment field counting as zero; WOFF's
// origChecksum is the same checksum of the uncompressed table, so it is
// verifiable whenever the table is stored uncompressed. Zero tables have
// checksum zero.
function sfnt(mutate?: (bytes: Uint8Array, view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(108);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  bytes.set([... "head"].map((char) => char.charCodeAt(0)), 12);
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  bytes.set([... "name"].map((char) => char.charCodeAt(0)), 28);
  view.setUint32(36, 100);
  view.setUint32(40, 8);
  mutate?.(bytes, view);
  return bytes;
}

function woff(mutate?: (bytes: Uint8Array, view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(80);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(8, 80);
  view.setUint16(12, 1);
  bytes.set([... "head"].map((char) => char.charCodeAt(0)), 44);
  view.setUint32(48, 64);
  view.setUint32(52, 16);
  view.setUint32(56, 16);
  mutate?.(bytes, view);
  return bytes;
}

describe('scanner font table checksum (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt or woff font as media only when its table checksums match its table data", () => {
    expect(wellFormedImage("a.ttf", sfnt())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt((_bytes, view) => view.setUint32(32, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt((_bytes, view) => view.setUint32(16, 0xdeadbeef)))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt((bytes) => { bytes[107] = 1; }))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt((_bytes, view) => view.setUint32(52, 0x12345678)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt((bytes, view) => { bytes[103] = 1; view.setUint32(32, 1); }))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff())).toBe("woff");
    expect(wellFormedImage("a.woff", woff((_bytes, view) => view.setUint32(60, 7)))).toBeNull();
    expect(wellFormedImage("a.woff", woff((bytes) => { bytes[79] = 1; }))).toBeNull();
    expect(wellFormedImage("a.woff", woff((_bytes, view) => { view.setUint32(56, 64); view.setUint32(60, 7); }))).toBe("woff");
  });
});
