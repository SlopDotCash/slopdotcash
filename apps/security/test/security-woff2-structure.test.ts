// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const base128 = (value: number): number[] => {
  const bytes = [value & 0x7f];
  for (let rest = Math.floor(value / 128); rest > 0; rest = Math.floor(rest / 128)) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
};
const entry = (index: number, origLength: number, version = 0, transformLength?: number): number[] => [
  (version << 6) | index,
  ...base128(origLength),
  ...(transformLength === undefined ? [] : base128(transformLength)),
];
const HEAD = entry(1, 54);
// Brotli streams of zero-filled table data, sized to each directory below.
const brotli = (length: number): number[] =>
  ({
    54: [27, 53, 0, 248, 39, 0, 194, 140, 0, 128, 1],
    58: [27, 57, 0, 248, 39, 0, 226, 140, 0, 0, 0],
    64: [27, 63, 0, 248, 39, 0, 226, 140, 0, 192, 0],
    66: [27, 65, 0, 248, 39, 0, 226, 140, 0, 0, 1],
    74: [27, 73, 0, 248, 39, 0, 226, 141, 0, 224, 1],
  })[length] ?? [];

interface Options {
  readonly flavor?: number;
  readonly count?: number;
  readonly compressedSize?: number;
  readonly collection?: ReadonlyArray<number>;
  readonly meta?: ReadonlyArray<number>;
  readonly priv?: ReadonlyArray<number>;
  readonly trailing?: ReadonlyArray<number>;
  readonly totalSfntSize?: number;
}

// totalSfntSize the directory names: 12 + 16*numTables + sum of original
// lengths, or the ttcf variant (collection header + per-font directories).
const expectedSfntSize = (directory: ReadonlyArray<number>, count: number, flavor: number, collection: ReadonlyArray<number>): number => {
  let offset = 0;
  const readBase128 = (): number => {
    let value = 0;
    for (;;) {
      const byte = directory[offset] ?? 0;
      offset += 1;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
  };
  let tables = 0;
  for (let i = 0; i < count; i += 1) {
    const flags = directory[offset] ?? 0;
    offset += 1;
    const index = flags & 0x3f;
    if (index === 63) offset += 4;
    tables += readBase128();
    const tag = ({ 3: "hmtx", 10: "glyf", 11: "loca" } as Record<number, string>)[index];
    if (((tag === "glyf" || tag === "loca") && flags >> 6 === 0) || (tag === "hmtx" && flags >> 6 === 1)) readBase128();
  }
  if (flavor !== 0x74746366) return 12 + 16 * count + tables;
  let at = 4;
  const readShort = (): number => {
    const code = collection[at] ?? 0;
    at += 1;
    if (code < 253) return code;
    if (code === 253) {
      const value = ((collection[at] ?? 0) << 8) | (collection[at + 1] ?? 0);
      at += 2;
      return value;
    }
    const value = (code === 255 ? 253 : 506) + (collection[at] ?? 0);
    at += 1;
    return value;
  };
  const version = ((collection[0] ?? 0) << 24) | ((collection[1] ?? 0) << 16) | ((collection[2] ?? 0) << 8) | (collection[3] ?? 0);
  const fonts = readShort();
  let size = 12 + 4 * fonts + (version === 0x00020000 ? 12 : 0) + tables;
  for (let font = 0; font < fonts; font += 1) {
    const fontTables = readShort();
    size += 12 + 16 * fontTables;
    at += 4;
    for (let i = 0; i < fontTables; i += 1) readShort();
  }
  return size;
};

const woff2 = (directory: ReadonlyArray<number>, streamLength: number, options: Options = {}): Uint8Array => {
  const compressed = brotli(streamLength);
  const meta = options.meta ?? [];
  const priv = options.priv ?? [];
  const metaOffset = meta.length === 0 ? 0 : 48 + directory.length + (options.collection?.length ?? 0) + compressed.length;
  const privOffset = priv.length === 0 ? 0 : (metaOffset === 0 ? 48 + directory.length + (options.collection?.length ?? 0) + compressed.length : metaOffset + meta.length);
  const bytes = new Uint8Array([
    ...new Uint8Array(48),
    ...directory,
    ...(options.collection ?? []),
    ...compressed,
    ...meta,
    ...priv,
    ...(options.trailing ?? []),
  ]);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, options.flavor ?? 0x00010000);
  view.setUint32(8, bytes.length);
  view.setUint16(12, options.count ?? 1);
  view.setUint32(16, options.totalSfntSize ?? expectedSfntSize(directory, options.count ?? 1, options.flavor ?? 0x00010000, options.collection ?? []));
  view.setUint32(20, options.compressedSize ?? compressed.length);
  view.setUint32(28, metaOffset);
  view.setUint32(32, meta.length);
  view.setUint32(36, meta.length === 0 ? 0 : 16);
  view.setUint32(40, privOffset);
  view.setUint32(44, priv.length);
  return bytes;
};

describe('scanner WOFF2 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF2 as media only when its directory and compressed block name a real font", () => {
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([...HEAD, 63, ...new TextEncoder().encode("zzzz"), 4], 58, { flavor: 0x4f54544f, count: 2 }))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(10, 100, 0, 20), ...entry(11, 8, 0, 0)], 74, { count: 3 }))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(10, 100, 3)], 54, { count: 2 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(3, 16, 1, 10)], 64, { count: 2 }))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { meta: [1, 2, 3], priv: [4, 5] }))).toBe("woff2");
    expect(
      wellFormedImage("a.woff2", woff2([...HEAD, ...entry(0, 12)], 66, { flavor: 0x74746366, count: 2, collection: [0, 1, 0, 0, 1, 2, 0, 1, 0, 0, 0, 1] })),
    ).toBe("woff2");

    const headerOnly = new Uint8Array(48);
    const headerView = new DataView(headerOnly.buffer);
    headerView.setUint32(0, 0x774f4632);
    headerView.setUint32(8, 48);
    headerView.setUint16(12, 1);
    expect(wellFormedImage("a.woff2", headerOnly)).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { flavor: 0xdeadbeef }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { count: 99 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(entry(0, 54), 54))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...HEAD], 54, { count: 2 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(entry(1, 12), 54))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(0, 12, 1)], 66, { count: 2 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(10, 100, 1), ...entry(11, 8, 3)], 74, { count: 3 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(10, 100, 0, 20), ...entry(11, 8, 0, 4)], 74, { count: 3 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([...HEAD, ...entry(3, 16, 2)], 64, { count: 2 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([1, 0x80, 54], 54))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { totalSfntSize: 0 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { totalSfntSize: 9999 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { totalSfntSize: 81 }))).toBeNull();
    expect(
      wellFormedImage("a.woff2", woff2([...HEAD, ...entry(0, 12)], 66, { flavor: 0x74746366, count: 2, collection: [0, 1, 0, 0, 1, 2, 0, 1, 0, 0, 0, 1], totalSfntSize: 0 })),
    ).toBeNull();
    expect(
      wellFormedImage("a.woff2", woff2([...HEAD, ...entry(0, 12)], 66, { flavor: 0x74746366, count: 2, collection: [0, 1, 0, 0, 1, 2, 0, 1, 0, 0, 0, 1], totalSfntSize: 82 })),
    ).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { compressedSize: 0 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { compressedSize: 4 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(HEAD, 54, { trailing: [0x0a] }))).toBeNull();
    expect(
      wellFormedImage("a.woff2", woff2([...HEAD, ...entry(0, 12)], 66, { flavor: 0x74746366, count: 2, collection: [0, 1, 0, 0, 1, 2, 0, 1, 0, 0, 0, 7] })),
    ).toBeNull();
  });
});
