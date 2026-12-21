import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

function storedZip(name: string, content: Uint8Array, localName = name): Uint8Array {
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(name);
  const localNameBytes = encoder.encode(localName);
  const crc = crc32(content);
  const local = new Uint8Array(30 + localNameBytes.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(4, 20, true);
  localView.setUint32(14, crc, true);
  localView.setUint32(18, content.length, true);
  localView.setUint32(22, content.length, true);
  localView.setUint16(26, localNameBytes.length, true);
  local.set(localNameBytes, 30);
  const central = new Uint8Array(46 + nameBytes.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(4, (3 << 8) | 20, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint32(16, crc, true);
  centralView.setUint32(20, content.length, true);
  centralView.setUint32(24, content.length, true);
  centralView.setUint16(28, nameBytes.length, true);
  centralView.setUint32(38, (0o100644 << 16) >>> 0, true);
  central.set(nameBytes, 46);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, 1, true);
  endView.setUint16(10, 1, true);
  endView.setUint32(12, central.length, true);
  endView.setUint32(16, local.length + content.length, true);
  const archive = new Uint8Array(local.length + content.length + central.length + end.length);
  archive.set(local, 0);
  archive.set(content, local.length);
  archive.set(central, local.length + content.length);
  archive.set(end, local.length + content.length + central.length);
  return archive;
}

describe("onlyZipEntry", () => {
  it("refuses an entry whose bytes fail their checksum or whose local name differs", () => {
    const content = new TextEncoder().encode("replay");
    const corrupted = storedZip("entry.json", content);
    corrupted[30 + "entry.json".length] ^= 0xff;
    expect(onlyZipEntry(corrupted, "entry.json", 1024)).toBeNull();
    expect(onlyZipEntry(storedZip("entry.json", content, "other.json"), "entry.json", 1024)).toBeNull();
  });
  it("still returns an intact entry", () => {
    const content = new TextEncoder().encode("replay");
    expect(onlyZipEntry(storedZip("entry.json", content), "entry.json", 1024)).toEqual(content);
  });
});
