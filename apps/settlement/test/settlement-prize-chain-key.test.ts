// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { expect, test } from "vitest";
import { prizeChainKey } from "../src/prizes/chainCache.ts";

test('a prize vault spelled 0X shares the chain cache key of its 0x spelling (spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount")', () => {
  const vault = "0xAbCdEf0000000000000000000000000000000001";
  expect(prizeChainKey("base-mainnet", `0X${vault.slice(2)}`)).toBe(prizeChainKey("base-mainnet", vault));
  expect(prizeChainKey("solana-mainnet", "SoLanaVaultCaseSensitive")).toContain("SoLanaVaultCaseSensitive");
});
