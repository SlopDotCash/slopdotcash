// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function box(type: string, body: Uint8Array = new Uint8Array(0)): Uint8Array {
  const bytes = new Uint8Array(8 + body.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(body, 8);
  return bytes;
}

function mp4(...boxes: Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(boxes.reduce((total, entry) => total + entry.length, 0));
  let offset = 0;
  for (const entry of boxes) {
    bytes.set(entry, offset);
    offset += entry.length;
  }
  return bytes;
}

const ftyp = box("ftyp", new TextEncoder().encode("isom\0\0\0\0isom"));
const moov = box("moov", box("trak"));

describe("security mp4 empty mdat", () => {
  it("accepts an MP4 whose movie data box holds media bytes", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, box("mdat", new Uint8Array([1]))))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, box("mdat"), box("mdat", new Uint8Array([1, 2, 3]))))).toBe("mp4");
  });

  it("rejects an MP4 whose movie data box holds no media bytes", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, box("mdat")))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(ftyp, box("moof"), moov, box("mdat")))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, box("mdat"), box("mdat")))).toBeNull();
  });
});
