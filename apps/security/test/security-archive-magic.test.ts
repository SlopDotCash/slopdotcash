// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { expect, test } from "vitest";
import { binaryMagic } from "../src/scanner/inspect/magic.ts";

test('an archive renamed as text is still an opaque artifact (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);
  expect(binaryMagic(bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00))).toBe(true); // zip
  expect(binaryMagic(bytes(0x1f, 0x8b, 0x08, 0x00))).toBe(true); // gzip
  expect(binaryMagic(bytes(0x28, 0xb5, 0x2f, 0xfd))).toBe(true); // zstd
  expect(binaryMagic(bytes(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00))).toBe(true); // xz
  expect(binaryMagic(bytes(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c))).toBe(true); // 7z
  expect(binaryMagic(bytes(0x52, 0x61, 0x72, 0x21, 0x1a, 0x07))).toBe(true); // rar
  expect(binaryMagic(bytes(0x21, 0x3c, 0x61, 0x72, 0x63, 0x68, 0x3e, 0x0a))).toBe(true); // ar
  expect(binaryMagic(bytes(0xce, 0xfa, 0xed, 0xfe))).toBe(true); // Mach-O 32-bit, byte-swapped
  expect(binaryMagic(bytes(66, 90, 104, 49))).toBe(true);
  expect(binaryMagic(bytes(66, 90, 104, 57, 49, 65, 89, 38, 83, 89))).toBe(true);
  expect(binaryMagic(bytes(66, 90, 104, 48))).toBe(false);
  expect(binaryMagic(bytes(66, 90, 104, 120))).toBe(false);
  expect(binaryMagic(bytes(0x50, 0x4b, 0x03, 0x05))).toBe(false);
  expect(binaryMagic(new TextEncoder().encode("plain text"))).toBe(false);
});
