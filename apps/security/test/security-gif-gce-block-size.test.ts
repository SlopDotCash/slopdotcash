// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (gce: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    1, 0, 1, 0, 0, 0, 0,
    ...gce,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, 2, 0x44, 0x01, 0,
    0x3b,
  ]);

describe('scanner GIF graphic control extension (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its graphic control extension is the fixed four-byte block", () => {
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 4, 0, 0, 0, 0, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 3, 0, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 5, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 4, 0, 0, 0, 0, 1, 0xaa, 0]))).toBeNull();
  });
});
