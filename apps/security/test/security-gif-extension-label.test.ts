// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 GIF89a, no global colour table, one image descriptor and trailer.
// GIF89a defines exactly four extension labels: graphic control (0xf9),
// comment (0xfe), plain text (0x01) and application (0xff).
const head = [...Buffer.from("GIF89a"), 1, 0, 1, 0, 0, 0, 0];
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b];
const gif = (extension: ReadonlyArray<number>): Uint8Array => new Uint8Array([...head, ...extension, ...image]);

describe("GIF extension labels", () => {
  it("accepts the four defined extension labels", () => {
    expect(wellFormedImage("a.gif", gif([]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xf9, 4, 0, 0, 0, 0, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xfe, 2, 0x68, 0x69, 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 0]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0x21, 0x01, 12, 0, 0, 0, 0, 1, 0, 1, 0, 8, 8, 0, 0, 1, 0x41, 0]))).toBe("gif");
  });

  it("rejects reserved extension labels", () => {
    expect(wellFormedImage("a.gif", gif([0x21, 0x99, 2, 0xaa, 0xbb, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0x00, 1, 0xaa, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0x21, 0xf8, 0]))).toBeNull();
  });
});
