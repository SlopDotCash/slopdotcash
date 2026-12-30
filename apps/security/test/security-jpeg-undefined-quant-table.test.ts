// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ITU-T T.81, JPEG): each frame component in a Start Of Frame
// segment names its quantization table selector Tq, and a Define Quantization
// Table segment defines the table for a selector. A scan cannot be decoded
// when a frame component selects a table no DQT segment has defined, so such
// a file is not a well-formed JPEG. A DQT segment may appear before or after
// the SOF segment, as long as it precedes the scan that uses the table.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: ReadonlyArray<number>): number[] => [0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data];
const dqt = (...tables: ReadonlyArray<number>): number[] => seg(0xdb, tables.flatMap((tq) => [tq, ...Array.from({ length: 64 }, () => 16)]));
const sof = (...tqs: ReadonlyArray<number>): number[] =>
  seg(0xc0, [8, 0, 1, 0, 1, tqs.length, ...tqs.flatMap((tq, index) => [index + 1, 0x11, tq])]);
const sos = seg(0xda, [1, 1, 0x00, 0, 63, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flatMap((part) => [...part]), 0x2a, 0xff, 0xd9]);

describe("scanner JPEG frame components select defined quantization tables (ITU-T T.81: SOF Tq names a DQT-defined table) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a JPEG whose frame component selects a defined table", () => {
    expect(wellFormedImage("a.jpg", jpeg(dqt(0), sof(0), sos))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof(0), dqt(0), sos))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dqt(0, 1), sof(0, 1), sos))).toBe("jpeg");
  });
  it("rejects a JPEG whose frame component selects a table no DQT defines", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof(0), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dqt(1), sof(0), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dqt(0), sof(0, 1), sos))).toBeNull();
  });
});
