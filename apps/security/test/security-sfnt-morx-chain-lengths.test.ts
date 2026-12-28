// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// chains: [chainLength, featureCount, subtableLengths]
const font = (morxLength: number, major: number, chains: Array<[number, number, number[]]>, minor = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + morxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "morx");
  view.setUint32(36, 100);
  view.setUint32(40, morxLength);
  if (morxLength >= 2) view.setUint16(100, major);
  if (morxLength >= 4) view.setUint16(102, minor);
  if (morxLength >= 8) view.setUint32(104, chains.length);
  let pos = 108;
  for (const [chainLength, features, subs] of chains) {
    if (pos + 16 <= 100 + morxLength) {
      view.setUint32(pos + 4, chainLength);
      view.setUint32(pos + 8, features);
      view.setUint32(pos + 12, subs.length);
    }
    let sub = pos + 16 + 12 * features;
    for (const subLength of subs) {
      if (sub + 4 <= 100 + morxLength) view.setUint32(sub, subLength);
      sub += Math.max(subLength, 12);
    }
    pos += Math.max(chainLength, 16);
  }
  return bytes;
};

describe('scanner sfnt morx chain lengths (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every morx chain and subtable it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(24, 2, [[16, 0, []]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(48, 3, [[40, 1, [12]]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(64, 2, [[28, 0, [12]], [28, 0, [12]]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 2, [[16, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, [[15, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, [[17, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, [[16, 1, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, [[16, 0, [12]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 2, [[28, 0, [11]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 2, [[28, 0, [13]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(40, 2, [[16, 0, []], [17, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 1, [[16, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 4, [[16, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, [[16, 0, []]], 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 2, [[16, 0, []]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 2, [[16, 0, []]]))).toBeNull();
  });
});
