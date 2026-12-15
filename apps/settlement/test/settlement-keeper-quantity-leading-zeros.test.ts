// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("keeper quantity spelling", () => {
  it("refuses a quantity spelled with leading zeros", () => {
    for (const text of ["0x00", "0x01", "0x0a", "0x000ff"]) expect(quantityOf(text)).toBeUndefined();
  });

  it("still reads a canonically spelled quantity", () => {
    expect(quantityOf("0x0")).toBe(0n);
    expect(quantityOf("0x1a")).toBe(26n);
    expect(quantityOf("0xFF")).toBe(255n);
    expect(quantityOf("0X1")).toBeUndefined();
    expect(quantityOf("0x")).toBeUndefined();
  });
});
