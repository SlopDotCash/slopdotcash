// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const le32 = (value: number) => be32(value).reverse();
const utf8 = (text: string) => new TextEncoder().encode(text);

function png(width: number, height: number): number[] {
  const chunk = (type: string, data: ReadonlyArray<number>) => [...be32(data.length), ...utf8(type), ...data, ...be32(crc32(Uint8Array.from([...utf8(type), ...data])))];
  return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [...be32(width), ...be32(height), 8, 2, 0, 0, 0]), ...chunk("IDAT", [...deflateSync(Uint8Array.from([0, 1, 2, 3]))]), ...chunk("IEND", [])];
}

function ico(entryWidth: number, entryHeight: number, image: ReadonlyArray<number>): Uint8Array {
  return Uint8Array.from([0, 0, 1, 0, 1, 0, entryWidth, entryHeight, 0, 0, 1, 0, 32, 0, ...le32(image.length), ...le32(22), ...image]);
}

describe('scanner ICO entry dimensions (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when its entry dimensions match the embedded image", () => {
    expect(wellFormedImage("a.ico", ico(1, 1, png(1, 1)))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(2, 1, png(1, 1)))).toBeNull();
    expect(wellFormedImage("a.ico", ico(1, 2, png(1, 1)))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0, 0, png(256, 256)))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0, 0, png(1, 1)))).toBeNull();
  });
});
