// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Matroska/WebM, Segment): the Info element is mandatory in a
// Segment, carrying the timestamp scale the clusters
// are read against; a Segment with no Info is not a complete WebM.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const el = (id: number[], payload: number[]): number[] => [...id, 0x80 | payload.length, ...payload];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const ebml = el([0x1a, 0x45, 0xdf, 0xa3], [...el([0x42, 0x86], [1]), ...el([0x42, 0x82], ascii("webm")), ...el([0x42, 0x87], [2])]);
const info = el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));
const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], [0x9c, 0x81, 0x01]));
const cluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xe7], [0]));
const seekHead = el([0x11, 0x4d, 0x9b, 0x74], []);
const voidEl = el([0xec], [0, 0, 0, 0]);
const webm = (parts: number[][]): Uint8Array => new Uint8Array([...ebml, ...el([0x18, 0x53, 0x80, 0x67], parts.flat())]);

describe("scanner WebM without Info (Matroska/WebM Segment: Info element is mandatory) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.webm", webm([info, tracks, cluster]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([tracks, info, cluster]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([seekHead, info, tracks, cluster]))).toBe("webm");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.webm", webm([tracks, cluster]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([tracks]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([voidEl, tracks, cluster]))).toBeNull();
  });
});
