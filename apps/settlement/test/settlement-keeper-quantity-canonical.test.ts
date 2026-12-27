import { assert, describe, it } from "@effect/vitest";
import { quantityOf } from "../src/keeper/units.ts";

describe("keeper RPC quantity spelling", () => {
  it("refuses padded quantities while accepting the canonical spellings an RPC quantity uses", () => {
    assert.deepStrictEqual(
      {
        paddedZero: quantityOf("0x00"),
        paddedValue: quantityOf("0x0ff"),
        paddedOne: quantityOf("0x0001"),
        zero: quantityOf("0x0"),
        value: quantityOf("0xff"),
        upperValue: quantityOf("0xFF"),
        empty: quantityOf("0x"),
        bare: quantityOf("ff"),
      },
      {
        paddedZero: undefined,
        paddedValue: undefined,
        paddedOne: undefined,
        zero: 0n,
        value: 255n,
        upperValue: 255n,
        empty: undefined,
        bare: undefined,
      },
    );
  });
});
