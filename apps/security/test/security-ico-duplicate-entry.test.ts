// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// An ICO directory lists each icon size once: two entries with the same
// dimensions and bit count leave two competing images for one size.
const dib = (width: number): number[] => {
  const bytes = new Array<number>(40 + Math.ceil(width * 4 / 4) * 4).fill(0);
  bytes[0] = 40;
  bytes[4] = width;
  bytes[8] = 2;
  bytes[14] = 32;
  return bytes;
};
const ico = (widths: ReadonlyArray<number>): Uint8Array => {
  const bodies = widths.map(dib);
  const entries = widths.flatMap((width, index) => {
    const offset = 6 + 16 * widths.length + bodies.slice(0, index).reduce((sum, body) => sum + body.length, 0);
    return [width, 1, 0, 0, 1, 0, 32, 0, bodies[index]?.length ?? 0, 0, 0, 0, offset, 0, 0, 0];
  });
  return new Uint8Array([0, 0, 1, 0, widths.length, 0, ...entries, ...bodies.flat()]);
};

describe('scanner ICO duplicate entry (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits an ICO whose entries have distinct sizes", () => {
    expect(wellFormedImage("a.ico", ico([1]))).toBe("ico");
    expect(wellFormedImage("a.ico", ico([1, 2]))).toBe("ico");
  });
  it("rejects an ICO carrying two entries for one size", () => {
    expect(wellFormedImage("a.ico", ico([1, 1]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([1, 2, 1]))).toBeNull();
  });
});
