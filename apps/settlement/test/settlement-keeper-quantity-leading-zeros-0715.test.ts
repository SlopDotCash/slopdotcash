import { describe, expect, it } from "vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("keeper quantities", () => {
  it("accepts only canonical hex quantities", () => {
    expect(quantityOf("0x0")).toBe(0n);
    expect(quantityOf("0x10")).toBe(16n);
    expect(quantityOf("0x00")).toBeUndefined();
    expect(quantityOf("0x01")).toBeUndefined();
    expect(quantityOf("0x")).toBeUndefined();
  });
});
