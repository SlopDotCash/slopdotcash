// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("quantityOf prefix case", () => {
  it("reads a quantity spelled with an uppercase prefix as the same quantity", () => {
    expect(quantityOf("0X1a")).toBe(26n);
    expect(quantityOf("0x1a")).toBe(26n);
    expect(quantityOf("0X")).toBeUndefined();
    expect(quantityOf("1a")).toBeUndefined();
  });
});
