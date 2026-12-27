// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const encoder = new TextEncoder();
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0x00, 0x02, 0x02, 0x4c, 0x01, 0x00];
const graphicControl = [0x21, 0xf9, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00];
const comment = [0x21, 0xfe, 0x01, 0x41, 0x00];
const plainText = [0x21, 0x01, 0x0c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0x05, ...encoder.encode("hello"), 0x00];
const application = [0x21, 0xff, 0x0b, ...encoder.encode("NETSCAPE2.0"), 0x03, 0x01, 0x00, 0x00, 0x00];
const gif = (version: string, blocks: ReadonlyArray<number>): Uint8Array =>
  Uint8Array.from([...encoder.encode(version), 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, ...blocks, 0x3b]);

describe('scanner gif version extensions (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a gif as media only when its extension blocks exist in the version its header names", () => {
    expect(wellFormedImage("a.gif", gif("GIF87a", image))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("GIF89a", [...graphicControl, ...image]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("GIF89a", [...comment, ...image]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("GIF89a", plainText))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("GIF89a", [...application, ...image]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif("GIF87a", [...graphicControl, ...image]))).toBeNull();
    expect(wellFormedImage("a.gif", gif("GIF87a", [...comment, ...image]))).toBeNull();
    expect(wellFormedImage("a.gif", gif("GIF87a", plainText))).toBeNull();
    expect(wellFormedImage("a.gif", gif("GIF87a", [...application, ...image]))).toBeNull();
  });
});
