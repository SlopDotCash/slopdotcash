// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): Uint8Array => new Uint8Array([...id, 0x80 | body.length, ...body]);
const webm = (maxIdLength: ReadonlyArray<number> | null, maxSizeLength: ReadonlyArray<number> | null): Uint8Array => {
  const head = element([0x1a, 0x45, 0xdf, 0xa3], [
    ...element([0x42, 0x86], [1]),
    ...element([0x42, 0xf7], [1]),
    ...(maxIdLength === null ? [] : element([0x42, 0xf2], maxIdLength)),
    ...(maxSizeLength === null ? [] : element([0x42, 0xf3], maxSizeLength)),
    ...element([0x42, 0x82], [...new TextEncoder().encode("webm")]),
    ...element([0x42, 0x87], [2]),
    ...element([0x42, 0x85], [2]),
  ]);
  const segment = element([0x18, 0x53, 0x80, 0x67], [...element([0x16, 0x54, 0xae, 0x6b], [])]);
  return new Uint8Array([...head, ...segment]);
};

describe('scanner WebM EBML header structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when its EBMLMaxIDLength is 4 and its EBMLMaxSizeLength is 8", () => {
    expect(wellFormedImage("a.webm", webm([4], [8]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(null, null))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([3], [8]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([0], [8]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([], [8]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([4], [4]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([4], [9]))).toBeNull();
  });
});
