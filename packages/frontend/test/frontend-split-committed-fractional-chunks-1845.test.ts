// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { splitCommitted } from "../src/screens/prizes/text.ts";
const potOf = (chunks: number, committedChunks: number) =>
  ({ chain: { split: { chunks, committedChunks } } }) as never;
describe("split committed fractional or infinite chunks", () => {
  it("never reads as committed for a fraction or infinity", () => {
    expect(splitCommitted(potOf(0.5, 2 ** 0.5 - 1))).toBe(false);
    expect(splitCommitted(potOf(1.5, 2 ** 1.5 - 1))).toBe(false);
    expect(splitCommitted(potOf(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY))).toBe(false);
    expect(splitCommitted(potOf(2, 2.5))).toBe(false);
  });
  it("still reads a real split as before", () => {
    expect(splitCommitted(potOf(1, 1))).toBe(true);
    expect(splitCommitted(potOf(3, 7))).toBe(true);
    expect(splitCommitted(potOf(3, 6))).toBe(false);
    expect(splitCommitted(potOf(0, 0))).toBe(false);
  });
});
