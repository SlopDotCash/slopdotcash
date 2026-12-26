// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
const ebml = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x40 | (body.length >> 8), body.length & 0xff, ...body];
const docType = (name: string): number[] => ebml([0x42, 0x82], utf8(name));
const tracks = ebml([0x16, 0x54, 0xae, 0x6b], [0]);
const info = ebml([0x15, 0x49, 0xa9, 0x66], [0]);
const seekHead = ebml([0x11, 0x4d, 0x9b, 0x74], [0]);
const cues = ebml([0x1c, 0x53, 0xbb, 0x6b], [0]);
const tags = ebml([0x12, 0x54, 0xc3, 0x67], [0]);
const chapters = ebml([0x10, 0x43, 0xa7, 0x70], [0]);
const cluster = ebml([0x1f, 0x43, 0xb6, 0x75], [0]);
const docTypeVersion = ebml([0x42, 0x87], [2]);
const webm = (header: ReadonlyArray<number>, segment: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...ebml([0x1a, 0x45, 0xdf, 0xa3], header), ...ebml([0x18, 0x53, 0x80, 0x67], segment)]);

describe('scanner WebM structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only with a single DocType and a single Tracks", () => {
    expect(wellFormedImage("a.webm", webm(docType("webm"), tracks))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docType("webm"), ...docType("matroska")], tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm(docType("webm"), [...tracks, ...tracks]))).toBeNull();
  });

  it("rejects duplicated singleton Segment parts and unknown/duplicated EBML header children", () => {
    for (const part of [info, seekHead, cues, tags, chapters]) {
      expect(wellFormedImage("a.webm", webm(docType("webm"), [...part, ...tracks]))).toBe("webm");
      expect(wellFormedImage("a.webm", webm(docType("webm"), [...part, ...part, ...tracks]))).toBeNull();
    }
    // Cluster may repeat.
    expect(wellFormedImage("a.webm", webm(docType("webm"), [...cluster, ...cluster, ...tracks]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docType("webm"), ...docTypeVersion], tracks))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...docType("webm"), ...docTypeVersion, ...docTypeVersion], tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm([...docType("webm"), ...ebml([0x42, 0x99], [1])], tracks))).toBeNull();
  });
});
