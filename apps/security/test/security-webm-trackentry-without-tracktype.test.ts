// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Matroska/WebM, TrackEntry): TrackType is mandatory in
// every TrackEntry and declares what the track carries; an entry with no
// TrackType is unclassifiable, so it is not a complete WebM.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const el = (id: number[], payload: number[]): number[] => [...id, 0x80 | payload.length, ...payload];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const ebml = el([0x1a, 0x45, 0xdf, 0xa3], [...el([0x42, 0x86], [1]), ...el([0x42, 0x82], ascii("webm")), ...el([0x42, 0x87], [2])]);
const info = el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));
const cluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xe7], [0]));
const trackNumber = el([0xd7], [1]);
const trackUid = el([0x73, 0xc5], [1]);
const trackType = el([0x83], [1]);
const codecId = el([0x86], ascii("V_VP8"));
const trackEntry = (fields: number[][]): number[] => el([0xae], fields.flat());
const completeEntry = trackEntry([trackNumber, trackUid, trackType, codecId]);
const webm = (entries: number[][]): Uint8Array =>
  new Uint8Array([...ebml, ...el([0x18, 0x53, 0x80, 0x67], [...info, ...el([0x16, 0x54, 0xae, 0x6b], entries.flat()), ...cluster])]);

describe("scanner WebM TrackEntry without TrackType (Matroska/WebM TrackEntry: TrackType is mandatory) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.webm", webm([completeEntry]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([trackEntry([trackType, trackNumber, trackUid, codecId])]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([completeEntry, trackEntry([el([0xd7], [2]), el([0x73, 0xc5], [2]), el([0x83], [2]), el([0x86], ascii("A_OPUS"))])]))).toBe("webm");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.webm", webm([trackEntry([trackNumber, trackUid, codecId])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([trackEntry([])]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([completeEntry, trackEntry([el([0xd7], [2]), el([0x73, 0xc5], [2]), el([0x86], ascii("A_OPUS"))])]))).toBeNull();
  });
});
