// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Matroska/WebM, video track): PixelHeight is mandatory
// in the Video element; a Video element with no PixelHeight is not a
// complete WebM.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const el = (id: number[], payload: number[]): number[] => [...id, 0x80 | payload.length, ...payload];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const ebmlVersion = el([0x42, 0x86], [1]);
const docType = el([0x42, 0x82], ascii("webm"));
const docTypeVersion = el([0x42, 0x87], [2]);
const docTypeReadVersion = el([0x42, 0x85], [2]);
const ebml = (fields: number[][]): number[] => el([0x1a, 0x45, 0xdf, 0xa3], fields.flat());
const timestampScale = el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]);
const muxingApp = el([0x4d, 0x80], ascii("mux"));
const writingApp = el([0x57, 0x41], ascii("write"));
const info = (fields: number[][]): number[] => el([0x15, 0x49, 0xa9, 0x66], fields.flat());
const cluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xe7], [0]));
const pixelWidth = el([0xb0], [0x02, 0x80]);
const pixelHeight = el([0xba], [0x01, 0x68]);
const video = (fields: number[][]): number[] => el([0xe0], fields.flat());
const entry = (fields: number[][]): number[] =>
  el([0xae], [...el([0xd7], [1]), ...el([0x73, 0xc5], [1]), ...el([0x83], [1]), ...el([0x86], ascii("V_VP8")), ...fields.flat()]);
const webm = (entries: number[][]): Uint8Array =>
  new Uint8Array([...ebml([ebmlVersion, docType, docTypeVersion, docTypeReadVersion]), ...el([0x18, 0x53, 0x80, 0x67], [...info([timestampScale, muxingApp, writingApp]), ...el([0x16, 0x54, 0xae, 0x6b], entries.flat()), ...cluster])]);

describe("scanner WebM video track without PixelHeight (Matroska/WebM video track: PixelHeight is mandatory) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.webm", webm([entry([video([pixelWidth, pixelHeight])])]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([entry([video([pixelHeight, pixelWidth])])]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([entry([video([pixelWidth, pixelHeight])]), entry([video([pixelWidth, pixelHeight])])]))).toBe("webm");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.webm", webm([entry([video([pixelWidth])])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([entry([video([])])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([entry([video([pixelWidth, pixelHeight])]), entry([video([pixelWidth])])]))).toBeNull();
  });
});
