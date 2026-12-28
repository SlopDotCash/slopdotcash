// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an fpgm (Font Program)
// table at 56 holding the given TrueType instruction stream. The fpgm table
// has no header: it is a bare instruction stream, and the only instructions
// with inline operands are the pushes (NPUSHB 0x40, NPUSHW 0x41, PUSHB
// 0xb0-0xb7, PUSHW 0xb8-0xbf), so a real fpgm table is non-empty and its
// push operands must land exactly inside the table.
const font = (program: ReadonlyArray<number> | null): Uint8Array => {
  const length = program?.length ?? 0;
  const bytes = new Uint8Array(56 + Math.ceil(length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, program === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (program !== null) {
    tag(28, "fpgm");
    view.setUint32(36, 56);
    view.setUint32(40, length);
    bytes.set(program, 56);
  }
  return bytes;
};

// Two fpgm entries: a valid first program, then a second fpgm holding the
// given stream. Every fpgm entry must be validated, not just one of them.
const fontDupFpgm = (second: ReadonlyArray<number>): Uint8Array => {
  const bytes = new Uint8Array(76 + Math.ceil(second.length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 12);
  tag(28, "fpgm");
  view.setUint32(36, 72);
  view.setUint32(40, 2);
  tag(44, "fpgm");
  view.setUint32(52, 76);
  view.setUint32(56, second.length);
  bytes.set([0xb0, 42], 72);
  bytes.set(second, 76);
  return bytes;
};

describe('scanner sfnt fpgm table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its fpgm instruction stream parses exactly", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([0xb0, 42]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([0xb8, 0, 1]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([0x40, 2, 10, 20]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([0x41, 1, 0, 5]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0xb0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0xb8, 0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0x40]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0x40, 3, 1, 2]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0x41, 2, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([0xb7, 1, 2, 3]))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFpgm([0xb0]))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFpgm([0xb0, 42]))).toBeNull();
  });
});
