// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { endRecordAt } from "../src/ingestion/zipLayout.ts";

function endRecord(comment: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(22 + comment.length);
  bytes.set([0x50, 0x4b, 0x05, 0x06], 0);
  bytes[20] = comment.length % 256;
  bytes[21] = Math.floor(comment.length / 256);
  bytes.set(comment, 22);
  return bytes;
}

describe("zip end of central directory lookup", () => {
  it("finds the end record before a plain archive comment", () => {
    expect(endRecordAt(endRecord(new TextEncoder().encode("hello")))).toBe(0);
  });

  it("skips an end-record signature inside the archive comment", () => {
    const comment = new Uint8Array(26);
    comment.set([0x50, 0x4b, 0x05, 0x06], 0);
    comment.set([1, 2, 3, 4], 22);
    expect(endRecordAt(endRecord(comment))).toBe(0);
  });

  it("rejects an end record whose comment length does not reach the end of the archive", () => {
    const bytes = new Uint8Array(27);
    bytes.set(endRecord(new Uint8Array(0)), 0);
    bytes.set([1, 2, 3, 4, 5], 22);
    expect(endRecordAt(bytes)).toBe(-1);
  });
});
