// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { directoryRecords, endRecordAt, entryData } from "../src/ingestion/zipLayout.ts";

function put16(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = value & 0xff;
  bytes[at + 1] = (value >> 8) & 0xff;
}

function put32(bytes: Uint8Array, at: number, value: number): void {
  put16(bytes, at, value & 0xffff);
  put16(bytes, at + 2, Math.floor(value / 65536) & 0xffff);
}

function storedArchive(local: Record<number, number>, central: Record<number, number>): Uint8Array {
  const name = "a.json";
  const content = new TextEncoder().encode("hello");
  const head = new Uint8Array(30 + name.length + content.length);
  head.set([0x50, 0x4b, 0x03, 0x04], 0);
  put32(head, 18, content.length);
  put32(head, 22, content.length);
  put16(head, 26, name.length);
  head.set([...name].map((character) => character.charCodeAt(0)), 30);
  head.set(content, 30 + name.length);
  for (const [at, value] of Object.entries(local)) put16(head, Number(at), value);
  const directory = new Uint8Array(46 + name.length);
  directory.set([0x50, 0x4b, 0x01, 0x02], 0);
  put32(directory, 20, content.length);
  put32(directory, 24, content.length);
  put16(directory, 28, name.length);
  directory.set([...name].map((character) => character.charCodeAt(0)), 46);
  for (const [at, value] of Object.entries(central)) put16(directory, Number(at), value);
  const bytes = new Uint8Array(head.length + directory.length + 22);
  bytes.set(head, 0);
  bytes.set(directory, head.length);
  const end = head.length + directory.length;
  bytes.set([0x50, 0x4b, 0x05, 0x06], end);
  put16(bytes, end + 8, 1);
  put16(bytes, end + 10, 1);
  put32(bytes, end + 12, directory.length);
  put32(bytes, end + 16, head.length);
  return bytes;
}

function entryError(bytes: Uint8Array): number {
  const directory = directoryRecords(bytes, endRecordAt(bytes));
  expect(directory.error).toBe(0);
  const record = directory.records[0];
  if (record === undefined) throw new Error("missing central record");
  return entryData(bytes, record).error;
}

describe("zip local and central headers", () => {
  it("accepts an entry whose local header agrees with the central directory", () => {
    expect(entryError(storedArchive({}, {}))).toBe(0);
  });

  it("refuses an entry whose local flags or method disagree with the central directory", () => {
    // Local header claims encryption (flag bit 0) or deflate (method 8); central says stored, plain.
    expect(entryError(storedArchive({ 6: 1 }, {}))).toBe(1);
    expect(entryError(storedArchive({ 8: 8 }, {}))).toBe(1);
    // Central claims deflate; local says stored.
    expect(entryError(storedArchive({}, { 10: 8 }))).toBe(1);
  });

  it("refuses an entry whose local checksum or sizes disagree with the central directory", () => {
    expect(entryError(storedArchive({ 14: 7 }, {}))).toBe(1);
    expect(entryError(storedArchive({ 18: 4 }, {}))).toBe(1);
    expect(entryError(storedArchive({ 22: 6 }, {}))).toBe(1);
  });

  it("still accepts a data-descriptor entry whose local checksum and sizes are left zero", () => {
    // Flag bit 3 in both headers: crc and sizes live in the descriptor after the data.
    const bytes = storedArchive({ 6: 8, 18: 0, 22: 0 }, { 8: 8 });
    expect(entryError(bytes)).toBe(0);
  });
});
