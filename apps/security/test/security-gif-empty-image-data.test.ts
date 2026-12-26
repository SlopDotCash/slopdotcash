// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const head = [...new TextEncoder().encode("GIF89a"), 1, 0, 1, 0, 0, 0, 0];
const frame = (data: ReadonlyArray<number>): ReadonlyArray<number> => [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, ...data];
const gif = (...frames: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => new Uint8Array([...head, ...frames.flat(), 0x3b]);

describe('scanner GIF empty image data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when every frame carries image data", () => {
    expect(wellFormedImage("a.gif", gif(frame([2, 0x44, 0x01, 0])))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(frame([2, 0x44, 0x01, 0]), frame([2, 0x44, 0x01, 0])))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(frame([0])))).toBeNull();
    expect(wellFormedImage("a.gif", gif(frame([0]), frame([2, 0x44, 0x01, 0])))).toBeNull();
    expect(wellFormedImage("a.gif", gif(frame([2, 0x44, 0x01, 0]), frame([0])))).toBeNull();
    expect(wellFormedImage("a.gif", gif())).toBeNull();
    // Plain-text extension alone (empty or with text) is not image data.
    const plainText = (text: ReadonlyArray<number>): ReadonlyArray<number> => [0x21, 0x01, 0x0c, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, ...text];
    expect(wellFormedImage("a.gif", gif(plainText([0])))).toBeNull();
    expect(wellFormedImage("a.gif", gif(plainText([2, 0x68, 0x69, 0])))).toBeNull();
    expect(wellFormedImage("a.gif", gif(plainText([2, 0x68, 0x69, 0]), frame([2, 0x44, 0x01, 0])))).toBe("gif");
  });
});
