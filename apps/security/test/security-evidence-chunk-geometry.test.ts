import { describe, expect, it } from "vitest";
import { chunked, partCount, partSize, slotAccepted } from "../src/evidence/chunks.ts";
describe("evidence chunk geometry", () => {
  it("impossible geometry counts and sizes nothing", () => {
    expect(partCount(0n, 10n)).toBe(0n);
    expect(partCount(10n, 0n)).toBe(0n);
    expect(partSize(10n, 4n, 3n)).toBe(0n);
    expect(partSize(10n, 0n, 0n)).toBe(0n);
    expect(chunked(10n, 0n)).toBe(false);
    expect(slotAccepted(0n, 0n, 0n)).toBe(false);
  });
  it("real geometry still reads", () => {
    expect(partCount(10n, 4n)).toBe(3n);
    expect(partSize(10n, 4n, 2n)).toBe(2n);
    expect(chunked(10n, 4n)).toBe(true);
    expect(slotAccepted(0n, 4n, 4n)).toBe(true);
  });
});
