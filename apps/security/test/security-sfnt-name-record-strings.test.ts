// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a name table at 56. The
// name header (format, count, stringOffset) is followed by count 12-byte
// name records; each record's string length and offset (from the start of
// the string storage at stringOffset) must land inside the table.
const font = (
  name: { format: number; storage: number; length: number; records: ReadonlyArray<readonly [number, number]>; langTags?: ReadonlyArray<readonly [number, number]> } | null,
): Uint8Array => {
  const length = name?.length ?? 0;
  const bytes = new Uint8Array(56 + Math.ceil(length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, name === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (name !== null) {
    tag(28, "name");
    view.setUint32(36, 56);
    view.setUint32(40, length);
    if (length >= 6) {
      view.setUint16(56, name.format);
      view.setUint16(58, name.records.length);
      view.setUint16(60, name.storage);
    }
    name.records.forEach(([stringLength, stringOffset], i) => {
      if (6 + 12 * i + 12 <= length) {
        view.setUint16(56 + 6 + 12 * i + 8, stringLength);
        view.setUint16(56 + 6 + 12 * i + 10, stringOffset);
      }
    });
    if (name.format === 1 && name.langTags !== undefined) {
      const langTagAt = 56 + 6 + 12 * name.records.length;
      if (langTagAt + 2 <= 56 + length) view.setUint16(langTagAt, name.langTags.length);
      name.langTags.forEach(([stringLength, stringOffset], i) => {
        if (langTagAt + 2 + 4 * i + 4 <= 56 + length) {
          view.setUint16(langTagAt + 2 + 4 * i, stringLength);
          view.setUint16(langTagAt + 2 + 4 * i + 2, stringOffset);
        }
      });
    }
  }
  return bytes;
};

describe('scanner sfnt name record strings (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every name record string lands in the name table", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 22, records: [[4, 0]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 30, length: 38, records: [[4, 0], [4, 4]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 1, storage: 24, length: 28, records: [[4, 0]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 22, records: [[0, 4]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 22, records: [[5, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 22, records: [[1, 4]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 30, length: 38, records: [[4, 0], [9, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 4, records: [] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 2, storage: 18, length: 22, records: [[4, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 30, length: 22, records: [[0, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 0, storage: 18, length: 34, records: [[4, 0], [4, 4]] }))).toBeNull();
    // Format 1: the langTagCount and its records sit between the name
    // records and string storage, and langTag strings are bounds-checked.
    expect(wellFormedImage("a.ttf", font({ format: 1, storage: 28, length: 32, records: [[4, 0]], langTags: [[4, 0]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ format: 1, storage: 20, length: 28, records: [[4, 0]], langTags: [[4, 0]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ format: 1, storage: 28, length: 32, records: [[4, 0]], langTags: [[8, 0]] }))).toBeNull();
  });
});
