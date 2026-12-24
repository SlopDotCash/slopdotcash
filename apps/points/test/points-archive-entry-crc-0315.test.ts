// spec/points/assessmentAudit.md, "A replay qualifies only an exact merged scope, and its private review is staged only on request after exact readback"
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { onlyZipEntry } from "../src/corrections/reviewed/replay/archive.ts";

function zipWithCrc(crc: number): Uint8Array {
  const name = new TextEncoder().encode("receipt.json");
  const data = new TextEncoder().encode('{"ok":true}');
  const local = 30 + name.length + data.length;
  const bytes = new Uint8Array(local + 46 + name.length + 22);
  const view = new DataView(bytes.buffer);
  const put = (at: number, value: number) => view.setUint32(at, value, true);
  put(0, 0x04034b50);
  put(14, crc);
  put(18, data.length);
  put(22, data.length);
  view.setUint16(26, name.length, true);
  bytes.set(name, 30);
  bytes.set(data, 30 + name.length);
  put(local, 0x02014b50);
  put(local + 16, crc);
  put(local + 20, data.length);
  put(local + 24, data.length);
  view.setUint16(local + 28, name.length, true);
  bytes.set(name, local + 46);
  const end = local + 46 + name.length;
  put(end, 0x06054b50);
  view.setUint16(end + 8, 1, true);
  view.setUint16(end + 10, 1, true);
  put(end + 12, 46 + name.length);
  put(end + 16, local);
  return bytes;
}

describe("onlyZipEntry", () => {
  it("refuses an entry whose CRC-32 does not match its bytes", () => {
    const data = new TextEncoder().encode('{"ok":true}');
    expect(onlyZipEntry(zipWithCrc(crc32(data)), "receipt.json", 1024)).toEqual(data);
    expect(onlyZipEntry(zipWithCrc(0), "receipt.json", 1024)).toBeNull();
  });
});
