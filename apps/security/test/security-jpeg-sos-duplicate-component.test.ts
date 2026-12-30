// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ITU-T T.81, JPEG): a Start Of Scan segment lists the Ns
// components in the scan, each identified by its scan component selector Csj.
// A scan carries each of its components once, so a selector repeated within
// one SOS header names the same component twice and the scan cannot be
// decoded as written; such a file is not a well-formed JPEG. Distinct
// selectors, and the same selector appearing again in a later scan, remain
// well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: ReadonlyArray<number>): number[] => [0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data];
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]);
const sos = (...selectors: ReadonlyArray<number>): number[] =>
  seg(0xda, [selectors.length, ...selectors.flatMap((selector) => [selector, 0x00]), 0, 63, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flatMap((part) => [...part]), 0x2a, 0xff, 0xd9]);

describe("scanner JPEG scan component selectors are distinct within a scan (ITU-T T.81: SOS Csj identifies each scan component once) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a JPEG whose scan lists each component once", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2, 3)))).toBe("jpeg");
  });

  it("admits the same selector again in a later scan", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2), sos(1)))).toBe("jpeg");
  });

  it("rejects a JPEG whose scan repeats a component selector", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2, 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(1, 2), sos(2, 2)))).toBeNull();
  });
});
