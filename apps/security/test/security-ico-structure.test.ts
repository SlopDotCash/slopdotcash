// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const le16 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff];
const le32 = (value: number): number[] => be32(value).reverse();
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...be32(data.length), ...body, ...be32(crc32(Uint8Array.from(body)))];
};
const png = (width: number, height: number): number[] => [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...chunk("IHDR", [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
  ...chunk("IDAT", [...deflateSync(Uint8Array.from([0, 1, 2, 3, 4]))]),
  ...chunk("IEND", []),
];
const bitmap = (width: number, height: number, depth: number): number[] => {
  const bytes = new Uint8Array(40 + height * (Math.ceil((width * depth) / 32) * 4 + Math.ceil(width / 32) * 4));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, width, true);
  view.setInt32(8, 2 * height, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, depth, true);
  return [...bytes];
};
interface Entry {
  readonly width: number;
  readonly height: number;
  readonly image: ReadonlyArray<number>;
  readonly colors?: number;
  readonly reserved?: number;
  readonly planes?: number;
  readonly depth?: number;
}
const ico = (entries: ReadonlyArray<Entry>): Uint8Array => {
  let offset = 6 + 16 * entries.length;
  const directory = entries.flatMap((entry) => {
    const head = [entry.width, entry.height, entry.colors ?? 0, entry.reserved ?? 0, ...le16(entry.planes ?? 1), ...le16(entry.depth ?? 32), ...le32(entry.image.length), ...le32(offset)];
    offset += entry.image.length;
    return head;
  });
  return Uint8Array.from([0, 0, 1, 0, ...le16(entries.length), ...directory, ...entries.flatMap((entry) => entry.image)]);
};

describe('scanner ICO structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when each entry names the image it points at", () => {
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(1, 1) }]))).toBe("ico");
    expect(wellFormedImage("a.ico", ico([{ width: 0, height: 0, image: png(256, 256) }]))).toBe("ico");
    expect(wellFormedImage("a.ico", ico([{ width: 2, height: 2, image: bitmap(2, 2, 24), depth: 24 }]))).toBe("ico");
    expect(wellFormedImage("a.ico", ico([{ width: 16, height: 16, image: png(1, 1) }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(16, 16) }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 0, height: 0, image: png(1, 1) }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 16, height: 16, image: bitmap(2, 2, 32) }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 2, height: 2, image: bitmap(2, 2, 24), depth: 32 }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(1, 1), reserved: 9 }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(1, 1), planes: 7 }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(1, 1), depth: 3 }]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([{ width: 1, height: 1, image: png(1, 1), colors: 200 }]))).toBeNull();
    const entry = { width: 1, height: 1, image: png(1, 1) };
    expect(wellFormedImage("a.ico", ico([entry, entry]))).toBeNull();
  });
});
