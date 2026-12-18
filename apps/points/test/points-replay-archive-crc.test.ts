// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

function storedZip(name: string, content: Buffer, crc: number): Uint8Array {
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt32LE(crc >>> 0, 14);
  local.writeUInt32LE(content.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(crc >>> 0, 16);
  central.writeUInt32LE(content.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nameBytes.length, 12);
  end.writeUInt32LE(30 + nameBytes.length + content.length, 16);
  return new Uint8Array(Buffer.concat([local, nameBytes, content, central, nameBytes, end]));
}

describe("replay archive entry checksum", () => {
  it("refuses a stored entry whose bytes do not match the central directory CRC (spec/points/assessmentAudit.md, \"A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback\")", () => {
    const content = Buffer.from("hello");
    expect(onlyZipEntry(storedZip("packet.json", content, crc32(content)), "packet.json", 100)).toEqual(new Uint8Array(content));
    expect(onlyZipEntry(storedZip("packet.json", Buffer.from("hellx"), crc32(content)), "packet.json", 100)).toBeNull();
  });
});
