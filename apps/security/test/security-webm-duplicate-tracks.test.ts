// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A WebM Segment carries at most one Tracks element: it declares the
// segment's tracks, so a second one leaves two competing declarations.
const element = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const header = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], [0x77, 0x65, 0x62, 0x6d]));
const tracks = element([0x16, 0x54, 0xae, 0x6b], []);
const padding = element([0xec], []);
const webm = (...children: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...header, ...element([0x18, 0x53, 0x80, 0x67], children.flat())]);

describe('scanner WebM duplicate Tracks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a WebM segment with a single Tracks element", () => {
    expect(wellFormedImage("a.webm", webm(tracks))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(padding, tracks))).toBe("webm");
  });
  it("rejects a WebM segment carrying two Tracks elements", () => {
    expect(wellFormedImage("a.webm", webm(tracks, tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks, padding, tracks))).toBeNull();
  });
});
