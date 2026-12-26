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

function archive(prefix: Buffer): Uint8Array {
  const label = Buffer.from("lib/arm64-v8a/libplayer.so");
  const packed = deflateRawSync(payload);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc32(payload), 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(payload.byteLength, 22);
  local.writeUInt16LE(label.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc32(payload), 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(payload.byteLength, 24);
  central.writeUInt16LE(label.length, 28);

  const directory = Buffer.concat([central, label]);
  const directoryOffset = local.length + label.length + packed.length;

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(directoryOffset, 16);

  return new Uint8Array(Buffer.concat([prefix, local, label, packed, directory, end]));
}

describe("official release copies in an archive with prepended data", () => {
  it("finds the identical file behind a self-extracting stub", () => {
    const stub = Buffer.from("#!/bin/sh\nexec unzip -o \"$0\"\n");
    expect(copiesInArchive(archive(stub), [wanted])).toEqual([wanted]);
  });

  it("still finds the identical file with no prefix", () => {
    expect(copiesInArchive(archive(Buffer.alloc(0)), [wanted])).toEqual([wanted]);
  });
});
