// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { wellFormedMp4, wellFormedPdf, wellFormedWebm } from "./documents.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const at = (bytes: Uint8Array, index: number): number => bytes[index] ?? 0;
const uint32 = (bytes: Uint8Array, index: number) => ((at(bytes, index) << 24) | (at(bytes, index + 1) << 16) | (at(bytes, index + 2) << 8) | at(bytes, index + 3)) >>> 0;
const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));

function wellFormedPng(bytes: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((value, index) => bytes[index] === value)) return false;
  let offset = 8;
  let first = true;
  let data = false;
  while (offset + 12 <= bytes.length) {
    const length = uint32(bytes, offset);
    const end = offset + 12 + length;
    if (length > 0x7fffffff || end > bytes.length) return false;
    const type = ascii(bytes, offset + 4, 4);
    if (!/^[A-Za-z]{4}$/u.test(type)) return false;
    if (first && (type !== "IHDR" || length !== 13)) return false;
    if (!first && type === "IHDR") return false;
    if (first) {
      const depths: Record<number, ReadonlyArray<number>> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      const color = at(bytes, offset + 17);
      if (
        uint32(bytes, offset + 8) === 0 ||
        uint32(bytes, offset + 12) === 0 ||
        !(depths[color]?.includes(at(bytes, offset + 16)) ?? false) ||
        at(bytes, offset + 18) !== 0 ||
        at(bytes, offset + 19) !== 0 ||
        at(bytes, offset + 20) > 1
      )
        return false;
    }
    first = false;
    if (crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== uint32(bytes, offset + 8 + length)) return false;
    offset = end;
    if (type === "IDAT") data = true;
    if (type === "IEND") return data && length === 0 && offset === bytes.length;
  }
  return false;
}

function skipJpegScan(bytes: Uint8Array, start: number): number {
  let offset = start;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    if (offset + 1 >= bytes.length) return -1;
    const next = at(bytes, offset + 1);
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (next === 0xff) {
      offset += 1;
      continue;
    }
    return offset;
  }
  return -1;
}

function wellFormedJpeg(bytes: Uint8Array): boolean {
  const n = bytes.length;
  if (n < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  if (bytes[n - 2] !== 0xff || bytes[n - 1] !== 0xd9) return false;
  let offset = 2;
  let hasSof = false;
  let hasSos = false;
  while (offset + 2 <= n) {
    if (bytes[offset] !== 0xff) return false;
    const marker = at(bytes, offset + 1);
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0x00 || marker === 0xd8) return false;
    if (marker === 0xd9) return hasSof && hasSos && offset + 2 === n;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 4 > n) return false;
    const length = (at(bytes, offset + 2) << 8) | at(bytes, offset + 3);
    if (length < 2 || offset + 2 + length > n) return false;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) hasSof = true;
    offset += 2 + length;
    if (marker === 0xda) {
      if (!hasSof) return false;
      hasSos = true;
      offset = skipJpegScan(bytes, offset);
      if (offset < 0) return false;
    }
  }
  return false;
}

function wellFormedGif(bytes: Uint8Array): boolean {
  const header = ascii(bytes, 0, 6);
  if (header !== "GIF87a" && header !== "GIF89a") return false;
  if (bytes.length < 14) return false;
  if (at(bytes, 6) + (at(bytes, 7) << 8) === 0 || at(bytes, 8) + (at(bytes, 9) << 8) === 0) return false;
  let offset = 13;
  if (at(bytes, 10) & 0x80) offset += 3 * 2 ** ((at(bytes, 10) & 0x07) + 1);
  const subBlocks = () => {
    for (;;) {
      if (offset >= bytes.length) return false;
      const size = at(bytes, offset);
      offset += 1 + size;
      if (size === 0) return offset <= bytes.length;
    }
  };
  let hasGraphic = false;
  while (offset < bytes.length) {
    const block = bytes[offset];
    if (block === 0x3b) return hasGraphic && offset === bytes.length - 1;
    if (block === 0x21) {
      if (offset + 2 >= bytes.length) return false;
      if (at(bytes, offset + 1) === 0x01) {
        if (at(bytes, offset + 2) !== 0x0c || offset + 15 > bytes.length) return false;
        hasGraphic = true;
      }
      offset += 2;
      if (!subBlocks()) return false;
    } else if (block === 0x2c) {
      if (offset + 10 > bytes.length) return false;
      if (at(bytes, offset + 5) + (at(bytes, offset + 6) << 8) === 0 || at(bytes, offset + 7) + (at(bytes, offset + 8) << 8) === 0) return false;
      hasGraphic = true;
      const packed = at(bytes, offset + 9);
      offset += 10;
      if (packed & 0x80) offset += 3 * 2 ** ((packed & 0x07) + 1);
      if (offset >= bytes.length || at(bytes, offset) < 2 || at(bytes, offset) > 8) return false;
      offset += 1;
      if (!subBlocks()) return false;
    } else return false;
  }
  return false;
}

function wellFormedWebp(bytes: Uint8Array): boolean {
  const le = (index: number) => (at(bytes, index) | (at(bytes, index + 1) << 8) | (at(bytes, index + 2) << 16) | (at(bytes, index + 3) << 24)) >>> 0;
  if (bytes.length < 20 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return false;
  if (le(4) + 8 !== bytes.length) return false;
  const first = ascii(bytes, 12, 4);
  if (first !== "VP8 " && first !== "VP8L" && first !== "VP8X") return false;
  let offset = 12;
  let chunks = 0;
  let hasImage = false;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) return false;
    const tag = ascii(bytes, offset, 4);
    if (!/^[A-Z0-9 ]{4}$/u.test(tag)) return false;
    const size = le(offset + 4);
    if (tag === "VP8X" && (chunks !== 0 || size !== 10)) return false;
    if (tag === "VP8 " || tag === "VP8L") hasImage = true;
    if (tag === "ANMF") {
      if (first !== "VP8X") return false;
      hasImage = true;
    }
    offset += 8 + size + (size % 2);
    chunks += 1;
  }
  return chunks > 0 && hasImage && offset === bytes.length;
}

const uint16 = (bytes: Uint8Array, index: number) => (at(bytes, index) << 8) | at(bytes, index + 1);
const align4 = (value: number) => Math.ceil(value / 4) * 4;
const printableTag = (bytes: Uint8Array, index: number) => bytes.subarray(index, index + 4).every((byte) => byte >= 0x20 && byte <= 0x7e);

interface FontTable {
  readonly tag: string;
  readonly offset: number;
  readonly length: number;
}

function tablesEnd(bytes: Uint8Array, directoryEnd: number, tables: ReadonlyArray<FontTable>): number | null {
  const tags = new Set<string>();
  let end = directoryEnd;
  for (const table of tables) {
    if (tags.has(table.tag) || table.offset < directoryEnd || table.offset % 4 !== 0 || table.offset + table.length > bytes.length) return null;
    tags.add(table.tag);
    end = Math.max(end, table.offset + table.length);
  }
  return end;
}

function directory(bytes: Uint8Array, start: number, count: number, size: number, read: (index: number) => FontTable | null): FontTable[] | null {
  const tables: FontTable[] = [];
  for (let i = 0; i < count; i += 1) {
    const index = start + size * i;
    const table = printableTag(bytes, index) ? read(index) : null;
    if (table === null) return null;
    tables.push(table);
  }
  return tables;
}

function wellFormedSfnt(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || ![0x00010000, 0x4f54544f, 0x74727565].includes(uint32(bytes, 0))) return false;
  const count = uint16(bytes, 4);
  const directoryEnd = 12 + 16 * count;
  if (count === 0 || directoryEnd > bytes.length) return false;
  const tables = directory(bytes, 12, count, 16, (index) => ({ tag: ascii(bytes, index, 4), offset: uint32(bytes, index + 8), length: uint32(bytes, index + 12) }));
  const end = tables === null ? null : tablesEnd(bytes, directoryEnd, tables);
  const head = tables?.findLast((table) => table.tag === "head" || table.tag === "bhed");
  return end !== null && head !== undefined && head.length >= 12 && bytes.length <= align4(end);
}

function wellFormedWoff(bytes: Uint8Array): boolean {
  if (bytes.length < 44 || uint32(bytes, 0) !== 0x774f4646 || uint32(bytes, 8) !== bytes.length || uint16(bytes, 14) !== 0) return false;
  const count = uint16(bytes, 12);
  const directoryEnd = 44 + 20 * count;
  if (count === 0 || directoryEnd > bytes.length) return false;
  const tables = directory(bytes, 44, count, 20, (index) => (uint32(bytes, index + 8) > uint32(bytes, index + 12) ? null : { tag: ascii(bytes, index, 4), offset: uint32(bytes, index + 4), length: uint32(bytes, index + 8) }));
  let end = tables === null ? null : tablesEnd(bytes, directoryEnd, tables);
  for (const [offsetAt, lengthAt] of [[24, 28], [36, 40]] as const) {
    const offset = uint32(bytes, offsetAt);
    const length = uint32(bytes, lengthAt);
    if (end === null || length === 0) continue;
    end = offset < directoryEnd || offset + length > bytes.length ? null : Math.max(end, offset + length);
  }
  return end !== null && bytes.length <= align4(end);
}

const WOFF2_KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT",
  "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH",
  "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar",
  "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
] as const;

function wellFormedWoff2(bytes: Uint8Array): boolean {
  const count = uint16(bytes, 12);
  const flavor = uint32(bytes, 4);
  if (bytes.length < 48 || uint32(bytes, 0) !== 0x774f4632 || uint32(bytes, 8) !== bytes.length || count === 0 || uint16(bytes, 14) !== 0) return false;
  if (![0x00010000, 0x4f54544f, 0x74727565, 0x74797031, 0x74746366].includes(flavor)) return false;
  let offset = 48;
  const base128 = (): number | null => {
    let value = 0;
    for (let i = 0; i < 5; i += 1) {
      if (offset >= bytes.length) return null;
      const byte = at(bytes, offset);
      offset += 1;
      if (i === 0 && byte === 0x80) return null;
      value = value * 128 + (byte & 0x7f);
      if (value > 0xffffffff) return null;
      if (!(byte & 0x80)) return value;
    }
    return null;
  };
  const short = (): number | null => {
    if (offset >= bytes.length) return null;
    const code = at(bytes, offset);
    offset += 1;
    if (code < 253) return code;
    if (code === 253) {
      if (offset + 2 > bytes.length) return null;
      const value = uint16(bytes, offset);
      offset += 2;
      return value;
    }
    if (offset >= bytes.length) return null;
    const value = (code === 255 ? 253 : 506) + at(bytes, offset);
    offset += 1;
    return value;
  };
  const tags: string[] = [];
  const versions: number[] = [];
  const origLengths: number[] = [];
  let stream = 0;
  for (let i = 0; i < count; i += 1) {
    if (offset >= bytes.length) return false;
    const flags = at(bytes, offset);
    offset += 1;
    const index = flags & 0x3f;
    const version = flags >> 6;
    let tag: string;
    if (index === 63) {
      if (offset + 4 > bytes.length || !printableTag(bytes, offset)) return false;
      tag = ascii(bytes, offset, 4);
      offset += 4;
    } else tag = WOFF2_KNOWN_TAGS[index] ?? "";
    const origLength = base128();
    if (origLength === null) return false;
    const outline = tag === "glyf" || tag === "loca";
    if (outline ? version !== 0 && version !== 3 : tag === "hmtx" ? version > 1 : version !== 0) return false;
    let length = origLength;
    if ((outline && version === 0) || (tag === "hmtx" && version === 1)) {
      const transformLength = base128();
      if (transformLength === null || (tag === "loca" ? transformLength !== 0 : transformLength === 0)) return false;
      length = transformLength;
    }
    if (tag === "head" && origLength < 54) return false;
    tags.push(tag);
    versions.push(version);
    origLengths.push(origLength);
    stream += length;
  }
  if (!tags.includes("head") || stream === 0) return false;
  // totalSfntSize (offset 16): sfnt header + table directory + original tables;
  // a collection adds the ttcf header, one offset per font (plus the version-2
  // DSIG fields), and each font's own header + directory over the shared tables.
  let expectedSfntSize = 12 + 16 * count + origLengths.reduce((sum, length) => sum + length, 0);
  if (flavor === 0x74746366) {
    if (offset + 4 > bytes.length || ![0x00010000, 0x00020000].includes(uint32(bytes, offset))) return false;
    const collectionVersion = uint32(bytes, offset);
    offset += 4;
    const fonts = short();
    if (fonts === null || fonts === 0) return false;
    expectedSfntSize = 12 + 4 * fonts + (collectionVersion === 0x00020000 ? 12 : 0) + origLengths.reduce((sum, length) => sum + length, 0);
    for (let font = 0; font < fonts; font += 1) {
      const tables = short();
      if (tables === null || tables === 0 || tables > count || offset + 4 > bytes.length) return false;
      expectedSfntSize += 12 + 16 * tables;
      if (![0x00010000, 0x4f54544f, 0x74727565, 0x74797031].includes(uint32(bytes, offset))) return false;
      offset += 4;
      const seen = new Set<number>();
      let head = false;
      for (let i = 0; i < tables; i += 1) {
        const index = short();
        if (index === null || index >= count || seen.has(index)) return false;
        seen.add(index);
        if (tags[index] === "head") head = true;
      }
      if (!head) return false;
    }
  } else {
    if (new Set(tags).size !== tags.length) return false;
    const glyf = tags.indexOf("glyf");
    const loca = tags.indexOf("loca");
    if ((glyf < 0) !== (loca < 0)) return false;
    if (glyf >= 0 && (versions[glyf] === 0) !== (versions[loca] === 0)) return false;
    if (glyf >= 0 && versions[glyf] === 0 && loca !== glyf + 1) return false;
  }
  if (uint32(bytes, 16) !== expectedSfntSize) return false;
  const compressed = uint32(bytes, 20);
  if (compressed === 0) return false;
  let end = offset + compressed;
  if (end > bytes.length) return false;
  for (const [offsetAt, lengthAt, origAt] of [[28, 32, 36], [40, 44, -1]] as const) {
    const blockOffset = uint32(bytes, offsetAt);
    const blockLength = uint32(bytes, lengthAt);
    if (blockLength === 0) {
      if (blockOffset !== 0 || (origAt >= 0 && uint32(bytes, origAt) !== 0)) return false;
      continue;
    }
    if (origAt >= 0 && uint32(bytes, origAt) === 0) return false;
    if (blockOffset < end || blockOffset > end + 3 || blockOffset + blockLength > bytes.length) return false;
    if (bytes.subarray(end, blockOffset).some((byte) => byte !== 0)) return false;
    end = blockOffset + blockLength;
  }
  return bytes.length - end <= 3 && bytes.subarray(end).every((byte) => byte === 0);
}

function wellFormedBitmap(bytes: Uint8Array): boolean {
  const le = (index: number) => at(bytes, index) | (at(bytes, index + 1) << 8) | (at(bytes, index + 2) << 16) | (at(bytes, index + 3) << 24);
  const width = le(4);
  const height = le(8) / 2;
  const depth = at(bytes, 14);
  if (bytes.length < 40 || le(0) !== 40 || width < 1 || width > 256 || !Number.isInteger(height) || height < 1 || height > 256 || le(16) !== 0 || ![1, 4, 8, 24, 32].includes(depth)) return false;
  const palette = depth > 8 ? 0 : 4 * (le(32) === 0 ? 2 ** depth : le(32));
  const pixels = 40 + palette + height * align4((width * depth) / 8);
  return bytes.length === pixels + height * align4(width / 8) || (depth === 32 && bytes.length === pixels);
}

function wellFormedIco(bytes: Uint8Array): boolean {
  const le = (index: number) => (at(bytes, index) | (at(bytes, index + 1) << 8) | (at(bytes, index + 2) << 16) | (at(bytes, index + 3) << 24)) >>> 0;
  const count = at(bytes, 4) | (at(bytes, 5) << 8);
  if (bytes.length < 22 || le(0) !== 0x00010000 || count === 0 || count > 64) return false;
  const images = Array.from({ length: count }, (_, index) => ({ size: le(6 + 16 * index + 8), offset: le(6 + 16 * index + 12) })).sort((a, b) => a.offset - b.offset);
  let end = 6 + 16 * count;
  for (const { size, offset } of images) {
    const body = bytes.subarray(offset, offset + size);
    if (offset !== end || offset + size > bytes.length || !(wellFormedPng(body) || wellFormedBitmap(body))) return false;
    end = offset + size;
  }
  return end === bytes.length;
}

function wellFormedIcns(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || ascii(bytes, 0, 4) !== "icns" || uint32(bytes, 4) !== bytes.length) return false;
  let offset = 8;
  let icons = 0;
  while (offset + 8 <= bytes.length) {
    const type = ascii(bytes, offset, 4);
    const size = uint32(bytes, offset + 4);
    if (size < 8 || offset + size > bytes.length) return false;
    const body = bytes.subarray(offset + 8, offset + size);
    if (/^ic(?:0[4-9]|1[0-4]|p[4-6])$/u.test(type)) {
      if (!wellFormedPng(body) && !(/^ic(?:0[45]|p[45])$/u.test(type) && ascii(body, 0, 4) === "ARGB" && body.length <= 4 + 4 * (32 * 32 + 8))) return false;
      icons += 1;
    } else if (type === "TOC ") {
      if (body.length > 512) return false;
    } else if (type === "icnV") {
      if (body.length !== 4) return false;
    } else return false;
    offset += size;
  }
  return icons > 0 && offset === bytes.length;
}

const IMAGE_FORMATS = [
  { extension: /\.png$/iu, format: "png", check: wellFormedPng },
  { extension: /\.jpe?g$/iu, format: "jpeg", check: wellFormedJpeg },
  { extension: /\.gif$/iu, format: "gif", check: wellFormedGif },
  { extension: /\.webp$/iu, format: "webp", check: wellFormedWebp },
  { extension: /\.(?:ttf|otf)$/iu, format: "sfnt", check: wellFormedSfnt },
  { extension: /\.woff$/iu, format: "woff", check: wellFormedWoff },
  { extension: /\.woff2$/iu, format: "woff2", check: wellFormedWoff2 },
  { extension: /\.ico$/iu, format: "ico", check: wellFormedIco },
  { extension: /\.icns$/iu, format: "icns", check: wellFormedIcns },
  { extension: /\.pdf$/iu, format: "pdf", check: wellFormedPdf },
  { extension: /\.(?:mp4|m4v|mov)$/iu, format: "mp4", check: wellFormedMp4 },
  { extension: /\.webm$/iu, format: "webm", check: wellFormedWebm },
] as const;

export type ImageFormat = (typeof IMAGE_FORMATS)[number]["format"];

/** @throws {never} */
export function wellFormedImage(path: string, bytes: Uint8Array): ImageFormat | null {
  for (const entry of IMAGE_FORMATS) if (entry.extension.test(path)) return entry.check(bytes) ? entry.format : null;
  return null;
}
