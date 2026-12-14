import { describe, expect, it } from "vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("settlement keeper quantity parsing", () => {
  it("a quantity with leading zeros is not a quantity", () => {
    expect(quantityOf("0x00")).toBeUndefined();
    expect(quantityOf("0x01")).toBeUndefined();
    expect(quantityOf("0x0")).toBe(0n);
    expect(quantityOf("0x10")).toBe(16n);
  });
});
