// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { directoryRecords, endRecordAt, entryData } from "../src/ingestion/zipLayout.ts";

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

function storedArchive(localName: string, centralName: string): Uint8Array {
  const content = new TextEncoder().encode("hello");
  const local = new Uint8Array(30 + localName.length + content.length);
  local.set([0x50, 0x4b, 0x03, 0x04], 0);
  put32(local, 18, content.length);
  put32(local, 22, content.length);
  put16(local, 26, localName.length);
  local.set([...localName].map((character) => character.charCodeAt(0)), 30);
  local.set(content, 30 + localName.length);
  const central = new Uint8Array(46 + centralName.length);
  central.set([0x50, 0x4b, 0x01, 0x02], 0);
  put32(central, 20, content.length);
  put32(central, 24, content.length);
  put16(central, 28, centralName.length);
  central.set([...centralName].map((character) => character.charCodeAt(0)), 46);
  const bytes = new Uint8Array(local.length + central.length + 22);
  bytes.set(local, 0);
  bytes.set(central, local.length);
  bytes.set([0x50, 0x4b, 0x05, 0x06], local.length + central.length);
  put16(bytes, local.length + central.length + 8, 1);
  put16(bytes, local.length + central.length + 10, 1);
  put32(bytes, local.length + central.length + 12, central.length);
  put32(bytes, local.length + central.length + 16, local.length);
  return bytes;
}

describe("zip entry data", () => {
  it("refuses an entry whose local header names a different file than the central directory", () => {
    for (const [localName, centralName, error] of [
      ["a.json", "a.json", 0],
      ["b.json", "a.json", 1],
      ["longer.json", "a.json", 1],
    ] as const) {
      const bytes = storedArchive(localName, centralName);
      const directory = directoryRecords(bytes, endRecordAt(bytes));
      expect(directory.error).toBe(0);
      const record = directory.records[0];
      if (record === undefined) throw new Error("missing central record");
      expect(entryData(bytes, record).error).toBe(error);
    }
  });
});

describe("zip entry local header agreement", () => {
  it("refuses an entry whose local header disagrees with the central directory", () => {
    const cases: ReadonlyArray<(bytes: Uint8Array) => void> = [
      (bytes) => put16(bytes, 8, 8),
      (bytes) => put16(bytes, 6, 1),
      (bytes) => put32(bytes, 14, 999),
      (bytes) => put32(bytes, 18, 999),
      (bytes) => put32(bytes, 22, 999),
    ];
    for (const mutate of cases) {
      const bytes = storedArchive("a.json", "a.json");
      mutate(bytes);
      const directory = directoryRecords(bytes, endRecordAt(bytes));
      expect(directory.error).toBe(0);
      const record = directory.records[0];
      if (record === undefined) throw new Error("missing central record");
      expect(entryData(bytes, record).error).toBe(1);
    }
  });

  it("accepts a data-descriptor entry whose local checksum and sizes are zero", () => {
    const bytes = storedArchive("a.json", "a.json");
    put16(bytes, 6, 8);
    put32(bytes, 18, 0);
    put32(bytes, 22, 0);
    const central = 30 + "a.json".length + "hello".length;
    put16(bytes, central + 8, 8);
    const directory = directoryRecords(bytes, endRecordAt(bytes));
    expect(directory.error).toBe(0);
    const record = directory.records[0];
    if (record === undefined) throw new Error("missing central record");
    expect(entryData(bytes, record).error).toBe(0);
  });

  it("accepts a small entry streamed with a local ZIP64 extra field, and refuses inconsistent ZIP64 sizes", () => {
    const plain = storedArchive("a.json", "a.json");
    const extra = new Uint8Array(20);
    put16(extra, 0, 1);
    put16(extra, 2, 16);
    put32(extra, 4, 5);
    put32(extra, 12, 5);
    const insertAt = 30 + "a.json".length;
    const bytes = new Uint8Array(plain.length + extra.length);
    bytes.set(plain.subarray(0, insertAt), 0);
    bytes.set(extra, insertAt);
    bytes.set(plain.subarray(insertAt), insertAt + extra.length);
    put32(bytes, 18, 4294967295);
    put32(bytes, 22, 4294967295);
    put16(bytes, 28, extra.length);
    put32(bytes, bytes.length - 22 + 16, 30 + "a.json".length + "hello".length + extra.length);
    const directory = directoryRecords(bytes, endRecordAt(bytes));
    expect(directory.error).toBe(0);
    const record = directory.records[0];
    if (record === undefined) throw new Error("missing central record");
    expect(entryData(bytes, record).error).toBe(0);
    put32(bytes, insertAt + 4, 999);
    expect(entryData(bytes, record).error).toBe(1);
    put32(bytes, insertAt + 4, 5);
    put16(bytes, 28, 0);
    expect(entryData(bytes, record).error).toBe(1);
  });
});
