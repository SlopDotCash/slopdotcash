// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ITU-T T.81, JPEG): the Start Of Scan header begins with Ns,
// the number of image components in the scan, and Ns ranges from 1 to 4.
// A scan declaring zero components carries no image data, and one declaring
// more than four components is outside the format, so neither can be decoded
// as written and such a file is not a well-formed JPEG. Scans declaring one
// to four components remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: ReadonlyArray<number>): number[] => [0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data];
const sof = seg(0xc0, [8, 0, 1, 0, 1, 4, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 4, 0x11, 0]);
const sos = (...selectors: ReadonlyArray<number>): number[] =>
  seg(0xda, [selectors.length, ...selectors.flatMap((selector) => [selector, 0x00]), 0, 63, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flatMap((part) => [...part]), 0x2a, 0xff, 0xd9]);

describe("scanner JPEG scan component count is one to four (ITU-T T.81: SOS Ns ranges from 1 to 4) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a JPEG whose scan declares one to four components", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2, 3, 4)))).toBe("jpeg");
  });

  it("admits a later scan declaring a different valid count", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2), sos(1)))).toBe("jpeg");
  });

  it("rejects a JPEG whose scan declares zero or more than four components", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos()))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2, 3, 4, 5)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2), sos()))).toBeNull();
  });
});
