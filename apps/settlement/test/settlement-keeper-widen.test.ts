// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { widen } from "../src/keeper/units.ts";

const citation = `spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"`;

describe("widen", () => {
  it(`widens only a non-negative whole quantity (${citation})`, () => {
    expect([widen(-5), widen(Number.NaN), widen(1.5), widen(0), widen(42)]).toEqual([0n, 0n, 0n, 0n, 42n]);
  });
});
