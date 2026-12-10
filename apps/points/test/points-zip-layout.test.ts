// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { endRecordAt } from "../src/ingestion/zipLayout.ts";

function endRecord(commentLength: number): Uint8Array {
  const bytes = new Uint8Array(22);
  bytes.set([0x50, 0x4b, 0x05, 0x06], 0);
  bytes[20] = commentLength & 0xff;
  bytes[21] = (commentLength >> 8) & 0xff;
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
