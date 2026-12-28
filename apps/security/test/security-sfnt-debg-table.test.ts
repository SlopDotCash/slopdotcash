// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a Debg table at 56 holding
// the given bytes. The private Debg table is a reverse-DNS namespaced JSON
// dict: its whole contents are one JSON object, nothing else.
const font = (debg: string | Uint8Array | null): Uint8Array => {
  const body = debg === null ? new Uint8Array(0) : debg instanceof Uint8Array ? debg : new TextEncoder().encode(debg);
  const bytes = new Uint8Array(debg === null ? 56 : 56 + Math.ceil(body.length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, debg === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (debg !== null) {
    tag(28, "Debg");
    view.setUint32(36, 56);
    view.setUint32(40, body.length);
    bytes.set(body, 56);
  }
  return bytes;
};

describe('scanner sfnt Debg table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Debg table is a single JSON object", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font("{}"))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font('{"com.example.lookup":{}}'))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(""))).toBeNull();
    expect(wellFormedImage("a.ttf", font("[]"))).toBeNull();
    expect(wellFormedImage("a.ttf", font('"x"'))).toBeNull();
    expect(wellFormedImage("a.ttf", font("null"))).toBeNull();
    expect(wellFormedImage("a.ttf", font("{"))).toBeNull();
    expect(wellFormedImage("a.ttf", font("{}x"))).toBeNull();
    expect(wellFormedImage("a.ttf", font("\x00\x01\x02\x03"))).toBeNull();
    // Invalid UTF-8 inside a JSON string is not a JSON text: fatal decoding
    // must reject it instead of substituting U+FFFD and parsing on.
    expect(wellFormedImage("a.ttf", font(new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d])))).toBeNull();
    // The table is the JSON object and nothing else: no surrounding whitespace.
    expect(wellFormedImage("a.ttf", font("{} \n"))).toBeNull();
    expect(wellFormedImage("a.ttf", font(" {}"))).toBeNull();
    expect(wellFormedImage("a.ttf", font("\t{}"))).toBeNull();
  });
});
