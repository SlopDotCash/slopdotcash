import { describe, expect, it } from "vitest";
import { spanWithin, validInstruction } from "../src/kernels/solanaWire.ts";

describe("Solana wire spans", () => {
  it('accepts only whole byte spans and program indexes (spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it")', () => {
    expect(spanWithin({ start: 0.5, end: 1.5 }, 2)).toBe(false);
    expect(spanWithin({ start: 0, end: 1 }, Number.NaN)).toBe(false);
    expect(spanWithin({ start: 0, end: 2 }, 2)).toBe(true);
    const record = { program: 0.5, accounts: { start: 0, end: 1 }, data: { start: 0, end: 1 } };
    expect(validInstruction(record, 2, 4)).toBe(false);
    expect(validInstruction({ ...record, program: 1 }, 2, 4)).toBe(true);
    expect(validInstruction({ ...record, program: 1 }, 2, Number.POSITIVE_INFINITY)).toBe(false);
  });
});
