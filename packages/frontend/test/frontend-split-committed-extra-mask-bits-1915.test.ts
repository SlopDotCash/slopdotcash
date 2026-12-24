import { describe, expect, it } from "vitest";
import { splitCommitted } from "../src/screens/prizes/text.ts";

const pot = (chunks: number, committedChunks: number) =>
  ({ chain: { split: { chunks, committedChunks } } }) as unknown as Parameters<typeof splitCommitted>[0];

describe("split committed mask", () => {
  it("is committed when every chunk bit is set, even with extra higher bits", () => {
    expect(splitCommitted(pot(2, 0b111))).toBe(true);
    expect(splitCommitted(pot(3, 0b1111))).toBe(true);
  });
  it("keeps ordinary masks unchanged", () => {
    expect(splitCommitted(pot(2, 0b11))).toBe(true);
    expect(splitCommitted(pot(2, 0b01))).toBe(false);
    expect(splitCommitted(pot(3, 0b101))).toBe(false);
  });
});
