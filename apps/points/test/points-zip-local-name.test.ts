// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { zipContent, zipEntries } from "../src/ingestion/archive.ts";

function zipOf(centralName: string, localName: string, extraLength = 0): Uint8Array {
  const central = new TextEncoder().encode(centralName);
  const local = new TextEncoder().encode(localName);
  const data = new TextEncoder().encode("hello");
  const crc = crc32(data);
  const bytes = new Uint8Array(30 + local.length + extraLength + data.length + 46 + central.length + 22);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, data.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, local.length, true);
  view.setUint16(28, extraLength, true);
  bytes.set(local, 30);
  bytes.set(data, 30 + local.length + extraLength);
  const at = 30 + local.length + extraLength + data.length;
  view.setUint32(at, 0x02014b50, true);
  view.setUint32(at + 16, crc, true);
  view.setUint32(at + 20, data.length, true);
  view.setUint32(at + 24, data.length, true);
  view.setUint16(at + 28, central.length, true);
  bytes.set(central, at + 46);
  const end = at + 46 + central.length;
  view.setUint32(end, 0x06054b50, true);
  view.setUint16(end + 8, 1, true);
  view.setUint16(end + 10, 1, true);
  view.setUint32(end + 12, 46 + central.length, true);
  view.setUint32(end + 16, at, true);
  return bytes;
}

describe("zip entry local header name", () => {
  it("reads an entry whose local header names the same file", () => {
    const bytes = zipOf("a.txt", "a.txt");
    const [entry] = zipEntries(bytes);
    expect(entry?.name).toBe("a.txt");
    expect(new TextDecoder().decode(zipContent(bytes, entry))).toBe("hello");
  });

  it("reads a matching entry with a local extra field", () => {
    const bytes = zipOf("a.txt", "a.txt", 4);
    const [entry] = zipEntries(bytes);
    expect(new TextDecoder().decode(zipContent(bytes, entry))).toBe("hello");
  });

  it.each([
    ["a.txt", "b.txt"],
    ["a.txt", "longer-name.txt"],
    ["longer-name.txt", "a.txt"],
  ])("refuses central %s whose local header names %s", (central, local) => {
    const bytes = zipOf(central, local);
    const [entry] = zipEntries(bytes);
    expect(entry?.name).toBe(central);
    expect(() => zipContent(bytes, entry)).toThrow("archive entry local header names another file");
  });
});
