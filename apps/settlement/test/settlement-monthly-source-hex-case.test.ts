// spec/settlement/monthly.md, "Obligations follow the frozen shares exactly, excluding only banned accounts"
import { describe, expect, it } from "vitest";
import type { Bytes32 } from "../src/chain/evm/abi.ts";
import { allocationRoot, sumTree, type MonthlyEntry } from "../src/chain/evm/monthlyRoot.ts";

const entry = (actor: bigint, source: string): MonthlyEntry => ({ actor, gross: 1000n, sourceDigest: source as Bytes32 });
const lower = `0x${"ab".repeat(32)}`;
const upper = `0x${"AB".repeat(32)}`;
const other = `0x${"cd".repeat(32)}`;

describe("monthly allocation sources", () => {
  it("refuses one source named twice in either hex case", () => {
    const entries = [entry(1n, lower), entry(2n, upper)];
    expect(() => allocationRoot(entries)).toThrow(RangeError);
    expect(() => sumTree(entries)).toThrow(RangeError);
    expect(() => allocationRoot([entry(1n, lower), entry(2n, lower)])).toThrow(RangeError);
  });

  it("still roots distinct sources", () => {
    const entries = [entry(1n, lower), entry(2n, other)];
    expect(allocationRoot(entries)).toMatch(/^0x[0-9a-f]{64}$/u);
    expect(sumTree(entries).root.total).toBe(2000n);
  });
});
