// spec/settlement/escrow.md, "On EVM a legacy V1 root commits every leaf at once and counts an identical existing award once"
import { describe, expect, it } from "vitest";
import type { Bytes32 } from "../src/chain/evm/abi.ts";
import { sumNode } from "../src/chain/evm/monthlyRoot.ts";

const hash = `0x${"11".repeat(32)}` as Bytes32;

describe("sumNode", () => {
  it("sums two in-range node totals", () => {
    expect(sumNode({ hash, total: 5n }, { hash, total: 10n }).total).toBe(15n);
  });

  it("refuses a negative node total even when the sum is in range", () => {
    expect(() => sumNode({ hash, total: -5n }, { hash, total: 10n })).toThrow(RangeError);
    expect(() => sumNode({ hash, total: 10n }, { hash, total: -5n })).toThrow(RangeError);
  });
});
