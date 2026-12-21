// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { decimal } from "../src/keeper/units.ts";

describe("keeper decimal reading", () => {
  it("reads a padded decimal as that amount", () => {
    expect(decimal(" 42 ")).toBe(42n);
    expect(decimal("0")).toBe(0n);
    expect(decimal(" ")).toBeUndefined();
    expect(decimal(" 4 2 ")).toBeUndefined();
  });
});
