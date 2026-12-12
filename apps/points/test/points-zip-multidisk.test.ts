// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { directoryRecords } from "../src/ingestion/zipLayout.ts";

function put16(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >> 8) & 0xff;
}

function put32(bytes: Uint8Array, at: number, value: number): void {
  put16(bytes, at, value & 0xffff);
  put16(bytes, at + 2, Math.floor(value / 65536) & 0xffff);
}

function archive(mutate?: (bytes: Uint8Array, end: number) => void): Uint8Array {
  const end = 47;
  const bytes = new Uint8Array(end + 22);
  bytes.set([0x50, 0x4b, 0x01, 0x02], 0);
  put16(bytes, 28, 1);
  bytes[46] = 0x61;
  bytes.set([0x50, 0x4b, 0x05, 0x06], end);
  put16(bytes, end + 8, 1);
  put16(bytes, end + 10, 1);
  put32(bytes, end + 12, 47);
  put32(bytes, end + 16, 0);
  mutate?.(bytes, end);
  return bytes;
}

describe("zip multi-disk end record", () => {
  it("accepts a single-disk archive", () => {
    expect(directoryRecords(archive(), 47)).toMatchObject({ error: 0, records: [{ nameStart: 46, nameEnd: 47 }] });
  });

  it("refuses an end record that places the archive or directory on another disk", () => {
    for (const bytes of [
      archive((value, end) => put16(value, end + 4, 1)),
      archive((value, end) => put16(value, end + 6, 1)),
      archive((value, end) => put16(value, end + 8, 0)),
      archive((value, end) => put16(value, end + 8, 2)),
    ]) {
      expect(directoryRecords(bytes, 47)).toEqual({ error: 1, records: [] });
    }
  });
});
