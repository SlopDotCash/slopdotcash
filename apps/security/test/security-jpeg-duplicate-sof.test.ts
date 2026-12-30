// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (JPEG, ITU T.81 compressed data format): a JPEG interchange
// stream carries one frame header (an SOFn marker segment: SOF0, SOF1, SOF2,
// ...) describing the image, followed by its scan(s). A second SOFn in the
// same stream redefines the frame mid-stream and is not a well-formed JPEG
// unless a DHP (Define Hierarchical Progression) segment opened a
// hierarchical progression, whose successive frames each carry their own
// SOFn. So a duplicate SOFn without a preceding DHP is rejected, while a
// single SOFn and the DHP multi-frame shape stay admitted.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, payload: ReadonlyArray<number>): number[] => [
  0xff,
  marker,
  ((payload.length + 2) >> 8) & 0xff,
  (payload.length + 2) & 0xff,
  ...payload,
];
const frame = [8, 0, 16, 0, 16, 1, 1, 0x11, 0];
const sof = (marker: number): number[] => segment(marker, frame);
const dhp = segment(0xde, frame);
const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flat(), ...sos, 0x11, 0x22, 0xff, 0xd9]);

describe("scanner JPEG duplicate SOF (ITU T.81: one frame header per stream, successive frames only under DHP hierarchical progression) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a JPEG with a single frame header", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(app0, sof(0xc2)))).toBe("jpeg");
  });
  it("admits successive frame headers under a DHP hierarchical progression", () => {
    expect(wellFormedImage("a.jpg", jpeg(dhp, sof(0xc0), sof(0xc0)))).toBe("jpeg");
  });
  it("rejects a second frame header without a DHP segment", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0), sof(0xc0)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0), sof(0xc2)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc2), app0, sof(0xc0)))).toBeNull();
  });
});
