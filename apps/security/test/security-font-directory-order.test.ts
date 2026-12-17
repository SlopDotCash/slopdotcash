// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sfnt = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  const bytes = new Uint8Array(directoryEnd + 16 * tags.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tags.length);
  tags.forEach((tag, index) => {
    bytes.set(new TextEncoder().encode(tag), 12 + 16 * index);
    view.setUint32(12 + 16 * index + 8, directoryEnd + 16 * index);
    view.setUint32(12 + 16 * index + 12, 16);
  });
  return bytes;
};

const woff = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 44 + 20 * tags.length;
  const bytes = new Uint8Array(directoryEnd + 16 * tags.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(8, bytes.length);
  view.setUint16(12, tags.length);
  tags.forEach((tag, index) => {
    bytes.set(new TextEncoder().encode(tag), 44 + 20 * index);
    view.setUint32(44 + 20 * index + 4, directoryEnd + 16 * index);
    view.setUint32(44 + 20 * index + 8, 16);
    view.setUint32(44 + 20 * index + 12, 16);
  });
  return bytes;
};

describe('scanner font directory order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its table directory entries ascend by tag", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "name"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "head"]))).toBeNull();
  });
});
