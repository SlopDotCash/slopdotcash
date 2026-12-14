// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { recordWithin } from "../src/ingestion/zipLayout.ts";

const record = { nameStart: 46, nameEnd: 52, method: 0, flags: 0, crc: 0, compressedSize: 4, size: 4, fileType: 0, localOffset: 0 };

describe("zip record bounds", () => {
  it("accepts only whole fields inside the archive", () => {
    expect(recordWithin(record, 100)).toBe(true);
    expect(recordWithin({ ...record, nameStart: 46.5 }, 100)).toBe(false);
    expect(recordWithin({ ...record, compressedSize: 1.5 }, 100)).toBe(false);
    expect(recordWithin({ ...record, localOffset: 101 }, 100)).toBe(false);
    expect(recordWithin(record, Number.POSITIVE_INFINITY)).toBe(false);
    expect(recordWithin({ ...record, nameEnd: Number.NaN }, 100)).toBe(false);
  });
});
