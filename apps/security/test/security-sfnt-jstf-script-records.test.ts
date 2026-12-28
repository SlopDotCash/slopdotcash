// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a JSTF version 1 table at
// 56. The JSTF header is 6 bytes (major, minor, jstfScriptCount) followed
// by 6-byte script records (tag, offset from the JSTF start). Each
// JstfScript table holds extender/def-lang-sys offsets (from its own
// start, 0 = null), a lang-sys count, and 6-byte lang-sys records.
type Setup = (view: DataView, offset: number, tag: (at: number, text: string) => void) => void;
const font = (jstfLength: number, setup?: Setup): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(jstfLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "JSTF");
  view.setUint32(36, 56);
  view.setUint32(40, jstfLength);
  if (jstfLength >= 2) view.setUint16(56, 1);
  setup?.(view, 56, tag);
  return bytes;
};
const oneScript = (length: number, scriptOffset: number, inner?: Setup): Uint8Array =>
  font(length, (view, offset, tag) => {
    view.setUint16(offset + 4, 1);
    tag(offset + 6, "latn");
    view.setUint16(offset + 10, scriptOffset);
    inner?.(view, offset + scriptOffset, tag);
  });

describe('scanner sfnt JSTF script records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every JSTF script record resolves inside the table", () => {
    expect(wellFormedImage("a.ttf", font(6))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", oneScript(18, 12))).toBe("sfnt");
    expect(
      wellFormedImage("a.ttf", oneScript(34, 12, (view, script, tag) => {
        view.setUint16(script, 16);
        view.setUint16(script + 2, 20);
        view.setUint16(script + 4, 1);
        tag(script + 6, "dflt");
        view.setUint16(script + 10, 12);
      })),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, (view, offset) => view.setUint16(offset, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, (view, offset) => view.setUint16(offset + 4, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(12, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(18, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(18, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(18, 12, (view, script) => view.setUint16(script + 4, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(24, 12, (view, script, tag) => {
      view.setUint16(script + 4, 1);
      tag(script + 6, "dflt");
    }))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(24, 12, (view, script, tag) => {
      view.setUint16(script + 4, 1);
      tag(script + 6, "dflt");
      view.setUint16(script + 10, 20);
    }))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(18, 12, (view, script) => view.setUint16(script, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", oneScript(18, 12, (view, script) => view.setUint16(script + 2, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(30, (view, offset, tag) => {
      view.setUint16(offset + 4, 2);
      tag(offset + 6, "latn");
      view.setUint16(offset + 10, 18);
      tag(offset + 12, "latn");
      view.setUint16(offset + 16, 24);
    }))).toBeNull();
  });
});
