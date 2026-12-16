// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

function zip(name: string, data: Buffer, options: { crc?: number; localCrc?: number; method?: number; stored?: Buffer } = {}): Uint8Array {
  const nameBytes = Buffer.from(name);
  const stored = options.stored ?? data;
  const crc = options.crc ?? crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(options.method ?? 0, 8);
  local.writeUInt32LE(options.localCrc ?? crc, 14);
  local.writeUInt32LE(stored.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(options.method ?? 0, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(stored.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nameBytes.length, 12);
  end.writeUInt32LE(30 + nameBytes.length + stored.length, 16);
  return new Uint8Array(Buffer.concat([local, nameBytes, stored, central, nameBytes, end]));
}

describe("only zip entry checksum", () => {
  it("reads a stored or deflated entry whose checksum matches its content", () => {
    const data = Buffer.from('{"ok":true}');
    expect(Buffer.from(onlyZipEntry(zip("receipt.json", data), "receipt.json", 1024) ?? []).toString()).toBe('{"ok":true}');
    const deflated = zip("receipt.json", data, { method: 8, stored: deflateRawSync(data) });
    expect(Buffer.from(onlyZipEntry(deflated, "receipt.json", 1024) ?? []).toString()).toBe('{"ok":true}');
  });

  it("refuses an entry whose recorded checksum does not match its content", () => {
    const data = Buffer.from('{"ok":true}');
    expect(onlyZipEntry(zip("receipt.json", data, { crc: 0 }), "receipt.json", 1024)).toBeNull();
    expect(onlyZipEntry(zip("receipt.json", data, { localCrc: 0 }), "receipt.json", 1024)).toBeNull();
    const deflated = zip("receipt.json", data, { method: 8, stored: deflateRawSync(data), crc: 0 });
    expect(onlyZipEntry(deflated, "receipt.json", 1024)).toBeNull();
  });
});
