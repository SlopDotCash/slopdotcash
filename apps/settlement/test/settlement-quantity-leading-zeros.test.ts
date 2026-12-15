// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("hex quantity", () => {
  it("refuses a leading zero", () => {
    expect(quantityOf("0x00")).toBeUndefined();
    expect(quantityOf("0x01")).toBeUndefined();
    expect(quantityOf("0x0a")).toBeUndefined();
  });
  it("still reads a canonical quantity", () => {
    expect(quantityOf("0x0")).toBe(0n);
    expect(quantityOf("0x1a")).toBe(26n);
    expect(quantityOf("0xa")).toBe(10n);
  });
});
