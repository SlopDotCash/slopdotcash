// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO/IEC 23009-1, EventMessageBox): emsg is a FullBox whose
// version is 0 or 1; the two versions lay out the event timing fields
// differently, and no other version is defined. An MP4 whose emsg declares
// an undefined version cannot be read as written and is not well-formed
// media; version 0, version 1, and files without emsg remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const box = (type: string, body: number[]): number[] => [...u32(8 + body.length), ...ascii(type), ...body];
// ftyp + optional emsg (version byte + flags) + moov + mdat.
const mp4 = (emsgVersion: number | null): Uint8Array =>
  new Uint8Array([
    ...box("ftyp", [...ascii("isom"), ...u32(0)]),
    ...(emsgVersion === null ? [] : box("emsg", [emsgVersion, 0, 0, 0])),
    ...box("moov", []),
    ...box("mdat", []),
  ]);

describe("scanner MP4 emsg version is 0 or 1 (ISO/IEC 23009-1 EventMessageBox) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an MP4 whose emsg declares a defined version, or none", () => {
    expect(wellFormedImage("a.mp4", mp4(0))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(1))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
  });

  it("rejects an MP4 whose emsg declares an undefined version", () => {
    expect(wellFormedImage("a.mp4", mp4(2))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(255))).toBeNull();
  });
});
