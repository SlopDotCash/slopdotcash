// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a Graphite Feat table at 56
// (distinct from the AAT "feat" table). The Feat header is 12 bytes: version
// Fixed (1.0 or 2.0), uint16 numFeat, then reserved fields. It is followed by
// numFeat 12-byte feature records (uint32 id, uint16 numSettings, uint16
// reserved, uint32 offset); each offset points past the records at
// numSettings 4-byte setting entries (int16 value, uint16 name index).
const font = (feat: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(feat.length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "Feat");
  view.setUint32(36, 56);
  view.setUint32(40, feat.length);
  bytes.set(feat, 56);
  return bytes;
};

const feat = (version: number, declared: number, records: ReadonlyArray<readonly [number, number]>, length?: number): Uint8Array => {
  const bytes = new Uint8Array(length ?? 12 + 12 * records.length + 16);
  const view = new DataView(bytes.buffer);
  if (bytes.length >= 4) view.setUint32(0, version);
  if (bytes.length >= 6) view.setUint16(4, declared);
  records.forEach(([settings, offset], i) => {
    const record = 12 + 12 * i;
    if (record + 12 > bytes.length) return;
    view.setUint32(record, 0x66656131 + i);
    view.setUint16(record + 4, settings);
    view.setUint32(record + 8, offset);
  });
  return bytes;
};

describe('scanner sfnt Graphite Feat feature records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Feat table holds every feature record and setting it declares", () => {
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 0, [], 12)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(feat(0x00020000, 1, [[2, 24]], 32)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 2, [[1, 36], [0, 40]], 40)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(feat(0x00030000, 0, [], 12)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 0, [], 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 2, [[0, 24]], 24)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 1, [[1, 0]], 32)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 1, [[1, 12]], 32)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 1, [[3, 24]], 32)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 1, [[1, 64]], 32)))).toBeNull();
    // Duplicate feature ids and non-zero reserved fields are structural
    // defects; setting ranges may overlap (shared entries are harmless).
    const dup = feat(0x00010000, 2, [[1, 36], [1, 40]], 44);
    new DataView(dup.buffer).setUint32(24, 0x66656131);
    expect(wellFormedImage("a.ttf", font(dup))).toBeNull();
    const reserved = feat(0x00010000, 1, [[1, 24]], 32);
    new DataView(reserved.buffer).setUint16(18, 1);
    expect(wellFormedImage("a.ttf", font(reserved))).toBeNull();
    expect(wellFormedImage("a.ttf", font(feat(0x00010000, 2, [[2, 36], [2, 36]], 44)))).toBe("sfnt");
  });
});
