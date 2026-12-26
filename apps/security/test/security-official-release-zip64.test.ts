// spec/security/admission.md, "A compiled file identical to an official release is not an unread file"
import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { copiesInArchive, type Wanted } from "../src/scanner/official/releases.ts";

const payload = new TextEncoder().encode("compiled player bytes");
const wanted: Wanted = {
  name: "libplayer.so",
  sha256: createHash("sha256").update(payload).digest("hex"),
  bytes: payload.byteLength,
};

function zip64Archive(entrySentinels: boolean): Uint8Array {
  const label = Buffer.from("lib/arm64-v8a/libplayer.so");
  const packed = deflateRawSync(payload);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(45, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(label.length, 26);

  const extra = Buffer.alloc(4 + 24);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(24, 2);
  extra.writeBigUInt64LE(BigInt(payload.byteLength), 4);
  extra.writeBigUInt64LE(BigInt(packed.length), 12);
  extra.writeBigUInt64LE(0n, 20);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(45, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc32(payload), 16);
  central.writeUInt32LE(entrySentinels ? 0xffffffff : packed.length, 20);
  central.writeUInt32LE(entrySentinels ? 0xffffffff : payload.byteLength, 24);
  central.writeUInt16LE(label.length, 28);
  central.writeUInt16LE(entrySentinels ? extra.length : 0, 30);
  central.writeUInt32LE(entrySentinels ? 0xffffffff : 0, 42);

  const directory = Buffer.concat(entrySentinels ? [central, label, extra] : [central, label]);
  const directoryOffset = local.length + label.length + packed.length;

  const zip64End = Buffer.alloc(56);
  zip64End.writeUInt32LE(0x06064b50, 0);
  zip64End.writeBigUInt64LE(44n, 4);
  zip64End.writeUInt16LE(45, 12);
  zip64End.writeUInt16LE(45, 14);
  zip64End.writeBigUInt64LE(1n, 24);
  zip64End.writeBigUInt64LE(1n, 32);
  zip64End.writeBigUInt64LE(BigInt(directory.length), 40);
  zip64End.writeBigUInt64LE(BigInt(directoryOffset), 48);

  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(directoryOffset + directory.length), 8);
  locator.writeUInt32LE(1, 16);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0xffff, 8);
  end.writeUInt16LE(0xffff, 10);
  end.writeUInt32LE(0xffffffff, 12);
  end.writeUInt32LE(0xffffffff, 16);

  return new Uint8Array(Buffer.concat([local, label, packed, directory, zip64End, locator, end]));
}

describe("official release copies in a ZIP64 archive", () => {
  it("finds the identical file when the end record is ZIP64", () => {
    expect(copiesInArchive(zip64Archive(false), [wanted])).toEqual([wanted]);
  });

  it("finds the identical file when the entry sizes and offset are ZIP64", () => {
    expect(copiesInArchive(zip64Archive(true), [wanted])).toEqual([wanted]);
  });
});
