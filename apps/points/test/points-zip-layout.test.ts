// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { directoryRecords, endRecordAt } from "../src/ingestion/zipLayout.ts";

function endRecord(commentLength: number): Uint8Array {
  const bytes = new Uint8Array(22);
  bytes.set([0x50, 0x4b, 0x05, 0x06], 0);
  bytes[20] = commentLength & 0xff;
  bytes[21] = (commentLength >> 8) & 0xff;
  return bytes;
}

function put16(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >> 8) & 0xff;
}

function put32(bytes: Uint8Array, at: number, value: number): void {
  put16(bytes, at, value & 0xffff);
  put16(bytes, at + 2, Math.floor(value / 65536) & 0xffff);
}

function centralDirectory(options: { extraLength?: number; commentLength?: number; directorySize?: number; padding?: number } = {}): Uint8Array {
  const end = 47 + (options.padding ?? 0);
  const bytes = new Uint8Array(end + 22);
  bytes.set([0x50, 0x4b, 0x01, 0x02], 0);
  put16(bytes, 28, 1);
  put16(bytes, 30, options.extraLength ?? 0);
  put16(bytes, 32, options.commentLength ?? 0);
  bytes[46] = 0x61;
  bytes.set([0x50, 0x4b, 0x05, 0x06], end);
  put16(bytes, end + 10, 1);
  put32(bytes, end + 12, options.directorySize ?? 47);
  put32(bytes, end + 16, 0);
  return bytes;
}

describe("zip end of central directory", () => {
  it("finds the real end record when the archive comment contains its signature", () => {
    const comment = new Uint8Array(30);
    comment.set([0x50, 0x4b, 0x05, 0x06], 0);
    const bytes = new Uint8Array(22 + comment.length);
    bytes.set(endRecord(comment.length), 0);
    bytes.set(comment, 22);
    expect(endRecordAt(bytes)).toBe(0);
  });

  it("finds the end record with no comment and with a plain comment", () => {
    expect(endRecordAt(endRecord(0))).toBe(0);
    const bytes = new Uint8Array(22 + 5);
    bytes.set(endRecord(5), 0);
    bytes.set([0x68, 0x65, 0x6c, 0x6c, 0x6f], 22);
    expect(endRecordAt(bytes)).toBe(0);
  });

  it("refuses a signature whose comment length does not reach the end of the archive", () => {
    expect(endRecordAt(endRecord(5))).toBe(-1);
    expect(endRecordAt(new Uint8Array(30))).toBe(-1);
  });
});

describe("zip central directory", () => {
  it("accepts a record that fits the declared directory, with or without a following gap", () => {
    for (const bytes of [centralDirectory(), centralDirectory({ padding: 20 })]) {
      expect(directoryRecords(bytes, bytes.length - 22)).toMatchObject({
        error: 0,
        records: [{ nameStart: 46, nameEnd: 47 }],
      });
    }
  });

  it("refuses junk bytes inside the declared directory size", () => {
    const junk = centralDirectory({ padding: 10, directorySize: 57 });
    expect(directoryRecords(junk, junk.length - 22).error).toBe(2);
    const empty = centralDirectory({ directorySize: 47 });
    put16(empty, empty.length - 22 + 10, 0);
    expect(directoryRecords(empty, empty.length - 22).error).toBe(2);
  });

  it("refuses a record whose extra field or comment crosses the declared directory end", () => {
    for (const bytes of [
      centralDirectory({ extraLength: 100 }),
      centralDirectory({ commentLength: 100 }),
      centralDirectory({ directorySize: 46 }),
    ]) {
      expect(directoryRecords(bytes, bytes.length - 22).error).toBe(3);
    }
  });
});
