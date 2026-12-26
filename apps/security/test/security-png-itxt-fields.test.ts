// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG iTXt carries a 1-79 byte keyword of printable Latin-1 (32-126 and
// 161-255) with no leading, trailing or consecutive spaces, a null
// separator, a compression flag (0 or 1), a compression-method byte (only
// 0, deflate, is defined), a null-terminated language tag, a
// null-terminated UTF-8 translated keyword, then UTF-8 text (compressed
// when the flag is 1).
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const uint32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const body = [...[...tag].map((char) => char.charCodeAt(0)), ...data];
  return [...uint32(data.length), ...body, ...uint32(crc32(body))];
};
const png = (itxt: ReadonlyArray<number> | null): Uint8Array => {
  const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]);
  const textChunk = itxt === null ? [] : chunk("iTXt", itxt);
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  const iend = chunk("IEND", []);
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...textChunk, ...idat, ...iend]);
};

const s=(t: string): number[] =>[...t].map(c=>c.charCodeAt(0));
const zlib=[0x78,0x9c,0xcb,0x48,0xcd,0xc9,0xc9,0x07,0x00,0x06,0x2c,0x02,0x15];
const itxt=(flag=0,method=0,lang="en",translated: ReadonlyArray<number>=s("Title"),text: ReadonlyArray<number>=s("Hello"),keyword: ReadonlyArray<number>=s("Title")): number[] =>[...keyword,0,flag,method,...s(lang),0,...translated,0,...text];
const cases: Record<string, Uint8Array> = {
 valid:png(itxt()), valid_empty_lang_translated:png(itxt(0,0,"",[],s("Hi"))),
 valid_compressed:png(itxt(1,0,"en",s("Title"),zlib)),
 valid_utf8_translated_text:png(itxt(0,0,"id",[0x4a,0x75,0x64,0x75,0x6c,0xc3,0xa9],[0xe2,0x9c,0x93])),
 valid_keyword79:png(itxt(0,0,"en",s("T"),s("x"),Array(79).fill(0x61))),
 valid_lang_tag:png(itxt(0,0,"zh-Hant-TW",s("T"),s("x"))),
 no_itxt:png(null),
 flag_2:png(itxt(2)), flag_255:png(itxt(255)),
 method_1_compressed:png(itxt(1,1,"en",s("T"),zlib)), method_1_uncompressed:png(itxt(0,1)),
 missing_flag_method:png([...s("Title"),0]), missing_method:png([...s("Title"),0,0]),
 no_keyword_separator:png(s("Titlehello")), empty_keyword:png(itxt(0,0,"en",s("T"),s("x"),[])),
 keyword_80:png(itxt(0,0,"en",s("T"),s("x"),Array(80).fill(0x61))),
 leading_space:png(itxt(0,0,"en",s("T"),s("x"),s(" Title"))),
 trailing_space:png(itxt(0,0,"en",s("T"),s("x"),s("Title "))),
 double_space:png(itxt(0,0,"en",s("T"),s("x"),s("My  Title"))),
 control_keyword:png(itxt(0,0,"en",s("T"),s("x"),[0x54,0x01])),
 missing_language_null:png([...s("Title"),0,0,0,...s("en")]),
 missing_translated_null:png([...s("Title"),0,0,0,...s("en"),0,...s("Title")]),
 bad_language_underscore:png(itxt(0,0,"en_US")), bad_language_space:png(itxt(0,0,"en US")),
 bad_utf8_translated:png(itxt(0,0,"en",[0xff,0xfe],s("x"))),
 bad_utf8_text:png(itxt(0,0,"en",s("T"),[0xc3,0x28])),
};

const valid = ["valid", "valid_empty_lang_translated", "valid_compressed", "valid_utf8_translated_text", "valid_keyword79", "valid_lang_tag", "no_itxt"].map((name) => name as string);
describe('scanner PNG iTXt fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its iTXt keyword, compression flag/method, language tag and UTF-8 fields are well-formed", () => {
    for (const [name, bytes] of Object.entries(cases)) {
      if (valid.includes(name)) expect(wellFormedImage("a.png", bytes), name).toBe("png");
      else expect(wellFormedImage("a.png", bytes), name).toBeNull();
    }
  });
});
