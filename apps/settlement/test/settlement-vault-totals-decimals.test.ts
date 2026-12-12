// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { describe, expect, it } from "vitest";
import { readTotals } from "../src/chain/evm/totals.ts";

const citation = 'spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"';

const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
const totals = `0x${"0".repeat(64 * 10)}`;
const token = word(0x833589fcd6edb6e08f4c7c32d4f71b54bda02913n);

describe("vault totals asset decimals", () => {
  it(`an asset decimals answer above the bound every other reader uses is malformed (${citation})`, () => {
    for (const decimals of [37n, 100n, 255n]) {
      expect(readTotals({ totals, token, decimals: word(decimals) })).toBe("MalformedAsset");
    }
  });

  it(`decimals within the bound still read (${citation})`, () => {
    for (const decimals of [0n, 6n, 18n, 36n]) {
      expect(readTotals({ totals, token, decimals: word(decimals) })).toMatchObject({ decimals: Number(decimals), native: false });
    }
  });
});
