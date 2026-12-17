import { describe, expect, it } from "vitest";
import { validInstruction } from "../src/kernels/solanaWire.ts";
describe("fractional wire instruction", () => {
  it("a fractional account span names no valid instruction", () => {
    const record = { program: 0, accounts: { start: 0.5, end: 2 }, data: { start: 2, end: 3 } };
    expect(validInstruction(record, 8, 2)).toBe(false);
    expect(validInstruction({ ...record, accounts: { start: 0, end: 2 } }, 8, 2)).toBe(true);
  });
});
