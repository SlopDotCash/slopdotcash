// spec/security/evidence.md, "References, permanent admission and pending uploads are separate"
import { describe, expect, it } from "vitest";
import { chunked, partCount, partSize, slotAccepted } from "../src/evidence/chunks.ts";

describe("evidence chunks", () => {
  it("counts and sizes the parts of a chunked upload", () => {
    expect(partCount(10n, 3n)).toBe(4n);
    expect(partSize(10n, 3n, 3n)).toBe(1n);
    expect(chunked(10n, 3n)).toBe(true);
    expect(slotAccepted(0n, 3n, 3n)).toBe(true);
  });

  it("does not throw or invent parts at the boundary", () => {
    expect(partCount(10n, 0n)).toBe(0n);
    expect(partCount(0n, 3n)).toBe(0n);
    expect(partCount(-5n, 3n)).toBe(0n);
    expect(partSize(10n, 3n, 4n)).toBe(0n);
    expect(partSize(10n, 3n, -1n)).toBe(0n);
    expect(chunked(10n, 0n)).toBe(false);
    expect(slotAccepted(0n, 0n, 0n)).toBe(false);
  });
});
