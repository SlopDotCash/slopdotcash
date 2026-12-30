// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedMp4 } from "../src/scanner/inspect/documents.ts";

const box = (type: string, bodyLength = 0): Uint8Array => {
  const bytes = new Uint8Array(8 + bodyLength);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  return bytes;
};
const mp4 = (...boxes: Uint8Array[]): Uint8Array => {
  const bytes = new Uint8Array(boxes.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of boxes) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
};

const fullBox = (type: string, ...children: Uint8Array[]): Uint8Array => {
  const inner = mp4(...children);
  const bytes = new Uint8Array(12 + inner.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(inner, 12);
  return bytes;
};

const nested = (type: string, ...children: Uint8Array[]): Uint8Array => {
  const inner = mp4(...children);
  const bytes = new Uint8Array(8 + inner.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(inner, 8);
  return bytes;
};

describe('scanner mp4 meta box (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when it carries at most one meta box", () => {
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("moov"), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("meta", 4), box("moov"), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("meta", 4), box("meta", 4), box("moov"), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("meta", 4), box("moov"), box("mdat", 4), box("meta", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("moov"), box("mdat", 4), box("meta", 4), box("meta", 4), box("meta", 4)))).toBe(false);
  });

  it("counts meta boxes nested inside container boxes too", () => {
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moov", box("meta", 4)), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moov", box("meta", 4), box("meta", 4)), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("meta", 4), nested("moov", box("meta", 4)), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moov", nested("trak", box("meta", 4)), nested("udta", box("meta", 4))), box("mdat", 4)))).toBe(false);
  });
  it("counts meta boxes inside moof and inside another meta too", () => {
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moof", box("meta", 4)), box("moov"), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moof", box("meta", 4), box("meta", 4)), box("moov"), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), nested("moof", nested("traf", box("meta", 4))), box("meta", 4), box("moov"), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), fullBox("meta", box("meta", 4)), box("moov"), box("mdat", 4)))).toBe(false);
  });
});
