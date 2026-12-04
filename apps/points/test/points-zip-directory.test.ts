// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { directoryRecords } from "../src/ingestion/zipLayout.ts";

function archive(extraLength: number, commentLength: number, present: number): { bytes: Uint8Array; end: number } {
  const end = 47 + present;
  const bytes = new Uint8Array(end + 22);
  bytes.set([0x50, 0x4b, 0x01, 0x02], 0);
  bytes[28] = 1;
  bytes[30] = extraLength;
  bytes[32] = commentLength;
  bytes[46] = 0x61;
  bytes.set([0x50, 0x4b, 0x05, 0x06], end);
  bytes[end + 10] = 1;
  bytes[end + 12] = end;
  return { bytes, end };
}

describe("zip central directory records", () => {
  it("accepts a record whose extra field and comment fit before the end record", () => {
    const { bytes, end } = archive(4, 3, 7);
    const directory = directoryRecords(bytes, end);
    expect(directory.error).toBe(0);
    expect(directory.records).toHaveLength(1);
    expect(directory.records[0]?.nameStart).toBe(46);
    expect(directory.records[0]?.nameEnd).toBe(47);
  });

  it("rejects a last record whose extra field runs past the end record", () => {
    const { bytes, end } = archive(10, 0, 0);
    expect(directoryRecords(bytes, end)).toEqual({ error: 3, records: [] });
  });

  it("rejects a last record whose comment runs past the end record", () => {
    const { bytes, end } = archive(0, 10, 0);
    expect(directoryRecords(bytes, end)).toEqual({ error: 3, records: [] });
  });
});
