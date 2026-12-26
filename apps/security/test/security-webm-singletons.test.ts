// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
const ebml = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x40 | (body.length >> 8), body.length & 0xff, ...body];
const docType = (name: string): number[] => ebml([0x42, 0x82], utf8(name));
const tracks = ebml([0x16, 0x54, 0xae, 0x6b], [0]);
const webm = (header: ReadonlyArray<number>, segment: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...ebml([0x1a, 0x45, 0xdf, 0xa3], header), ...ebml([0x18, 0x53, 0x80, 0x67], segment)]);

describe('scanner WebM structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only with a single DocType and a single Tracks", () => {
    expect(wellFormedImage("a.webm", webm(docType("webm"), tracks))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docType("webm"), ...docType("matroska")], tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm(docType("webm"), [...tracks, ...tracks]))).toBeNull();
  });
});
