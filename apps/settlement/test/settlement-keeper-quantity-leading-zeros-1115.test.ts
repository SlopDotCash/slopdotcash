// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { decimal, quantityOf } from "../src/keeper/units.ts";

describe("keeper quantities", () => {
  it("reads canonical quantities as before", () => {
    expect(quantityOf("0x0")).toBe(0n);
    expect(quantityOf("0xff")).toBe(255n);
    expect(quantityOf("0xFF")).toBe(255n);
    expect(quantityOf("0xa0")).toBe(160n);
    expect(decimal("0")).toBe(0n);
    expect(decimal("255")).toBe(255n);
  });

  it("refuses a quantity spelled with leading zeros", () => {
    expect(quantityOf("0x00")).toBeUndefined();
    expect(quantityOf("0x00ff")).toBeUndefined();
    expect(quantityOf("0x0f")).toBeUndefined();
    expect(decimal("00")).toBeUndefined();
  });

  it("still refuses non-quantities", () => {
    expect(quantityOf("0x")).toBeUndefined();
    expect(quantityOf("ff")).toBeUndefined();
    expect(quantityOf("0Xff")).toBeUndefined();
    expect(quantityOf("")).toBeUndefined();
  });
});
