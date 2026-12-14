// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { assert, describe, it } from "@effect/vitest";
import { decimal, quantityOf } from "../src/keeper/units.ts";

const citation = `spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"`

describe("keeper units", () => {
  it(`bounds keeper unit text to one word of digits (${citation})`, () => {
    assert.deepStrictEqual([decimal("0"), decimal("9".repeat(78))?.toString().length, decimal("9".repeat(79)), decimal("9".repeat(5000)), quantityOf("0x" + "f".repeat(64))?.toString(16).length, quantityOf("0x" + "f".repeat(65)), quantityOf("0x" + "f".repeat(5000))], [0n, 78, undefined, undefined, 64, undefined, undefined])
  })
})
