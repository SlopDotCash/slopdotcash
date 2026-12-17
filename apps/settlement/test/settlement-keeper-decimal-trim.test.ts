// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { decimal } from "../src/keeper/units.ts";

describe("decimal whitespace", () => {
  it("parses a keeper decimal spelled with surrounding whitespace", () => {
    expect(decimal(" 12345\n")).toBe(12345n);
    expect(decimal("12345")).toBe(12345n);
    expect(decimal(" 0 ")).toBe(0n);
  });
  it("still refuses non-canonical and blank spellings", () => {
    expect(decimal(" 0123 ")).toBeUndefined();
    expect(decimal("   ")).toBeUndefined();
    expect(decimal(" 12.5 ")).toBeUndefined();
  });
});
