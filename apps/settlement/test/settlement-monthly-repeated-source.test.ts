// spec/settlement/escrow.md, "On EVM a legacy V1 root commits every leaf at once and counts an identical existing award once"
import { describe, expect, it } from "vitest";
import type { Bytes32, Hex } from "../src/chain/evm/abi.ts";
import { allocationRoot, commitMonthlyCalldata } from "../src/chain/evm/monthlyRoot.ts";
import type { Period } from "../src/kernels/calendar.ts";

const sourceDigest = `0x${"11".repeat(32)}` as Bytes32;
const entries = [
  { actor: 7n, gross: 100n, sourceDigest },
  { actor: 8n, gross: 200n, sourceDigest },
];
const signature = `0x${"22".repeat(65)}` as Hex;

describe("legacy monthly allocation sources", () => {
  it("refuses two leaves for one source", () => {
    expect(() => allocationRoot(entries)).toThrowError(new RangeError("Repeated monthly source"));
    expect(() => commitMonthlyCalldata(202611 as Period, entries, signature)).toThrowError(new RangeError("Repeated monthly source"));
  });
});
