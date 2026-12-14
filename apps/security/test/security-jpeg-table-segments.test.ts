// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function segment(marker: number, payload: Uint8Array): Uint8Array {
  return joined([Uint8Array.of(0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff), payload]);
}

function jpeg(pre: Uint8Array = new Uint8Array(0)): Uint8Array {
  const sof = Uint8Array.of(0xff, 0xc0, 0, 17, 8, 1, 0x68, 2, 0x80, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
  const sos = Uint8Array.of(0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);
  return joined([Uint8Array.of(0xff, 0xd8), pre, sof, sos, new Uint8Array(64).fill(0x11), Uint8Array.of(0xff, 0xd9)]);
}

function dqt(selector: number, tableBytes: number): Uint8Array {
  return joined([Uint8Array.of(selector), new Uint8Array(tableBytes)]);
}

function dht(selector: number, counts: ReadonlyArray<number>, symbols: number): Uint8Array {
  const head = new Uint8Array(17);
  head[0] = selector;
  head.set(counts, 1);
  return joined([head, new Uint8Array(symbols)]);
}

const counts4 = [0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

describe('JPEG table segments (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires DQT, DHT and DRI segments to carry their fixed structure", () => {
    expect(wellFormedImage("photo.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, dqt(0x00, 64))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, dqt(0x13, 128))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, joined([dqt(0x00, 64), dqt(0x11, 128)]))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, counts4, 4))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x13, counts4, 4))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, joined([dht(0x00, counts4, 4), dht(0x10, counts4, 4)]))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdd, Uint8Array.of(0, 8))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, new Uint8Array(0))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, Uint8Array.of(0))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, dqt(0x20, 64))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, dqt(0x04, 64))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdb, dqt(0x00, 63))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, new Uint8Array(0))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, counts4, 3))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x20, counts4, 4))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x04, counts4, 4))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, [200, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 300))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2))))).toBe("jpeg");
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 3))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xc4, dht(0x00, [1, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdd, Uint8Array.of(0))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdd, new Uint8Array(0))))).toBeNull();
    expect(wellFormedImage("photo.jpg", jpeg(segment(0xdd, new Uint8Array(4))))).toBeNull();
  });
});
