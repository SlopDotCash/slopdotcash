// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (extension: number[]): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    1, 0, 1, 0, 0, 0, 0,
    ...extension,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, 2, 0x44, 0x01, 0,
    0x3b,
  ]);

describe('scanner GIF extension blocks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when each extension carries the block size its label fixes", () => {
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 4, 0, 0, 0, 0, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 3, 0, 0, 0, 0]))).toBeNull();
    expect(
      wellFormedImage("a.gif", gif([0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0])),
    ).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xff, 3, 1, 2, 3, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xfe, 3, 65, 66, 67, 0]))).toBe("gif");
  });
});
