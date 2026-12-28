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

describe('scanner mp4 pdin box (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when it carries at most one pdin progressive-download box", () => {
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("moov"), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("pdin", 12), box("moov"), box("mdat", 4)))).toBe(true);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("pdin", 12), box("pdin", 12), box("moov"), box("mdat", 4)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("pdin", 12), box("moov"), box("mdat", 4), box("pdin", 12)))).toBe(false);
    expect(wellFormedMp4(mp4(box("ftyp", 8), box("moov"), box("mdat", 4), box("pdin", 12), box("pdin", 12), box("pdin", 12)))).toBe(false);
  });
});
