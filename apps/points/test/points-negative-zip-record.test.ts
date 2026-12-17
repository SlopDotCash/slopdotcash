import { describe, expect, it } from "vitest";
import { recordWithin } from "../src/ingestion/zipLayout.ts";
describe("negative zip record", () => {
  it("a zip record naming a negative method is not within its archive", () => {
    const record = { nameStart: 46, nameEnd: 50, method: 0, flags: 0, crc: 123, compressedSize: 4, size: 4, fileType: 32768, localOffset: 0 };
    expect(recordWithin({ ...record, method: -1 }, 100)).toBe(false);
    expect(recordWithin({ ...record, crc: -1 }, 100)).toBe(false);
    expect(recordWithin({ ...record, fileType: -4096 }, 100)).toBe(false);
    expect(recordWithin(record, 100)).toBe(true);
  });
});
