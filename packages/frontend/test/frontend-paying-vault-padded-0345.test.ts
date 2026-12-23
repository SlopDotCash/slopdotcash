// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";
const VAULT = "0x4F891b8c3d3fab9150fcdc94176b96863cd02899";
const pays = (network: string) => network === "base-mainnet" || network === "solana-mainnet";
const vault = (network: string, address: string, freeBalance: bigint | null) => ({ network, vault: address, freeBalance }) as never;
describe("paying vault recorded padded", () => {
  it("still counts its free balance, once", () => {
    const deployments = [
      { network: " Base-Mainnet ", vault: ` ${VAULT} ` },
      { network: "BASE-MAINNET", vault: VAULT.toUpperCase() },
      { network: "\tsolana-mainnet\n", vault: " AbCdEfGh " },
    ];
    const vaults = [
      vault("base-mainnet", VAULT.toLowerCase(), 250_000_000n),
      vault("solana-mainnet", "AbCdEfGh", 5n),
      vault("solana-mainnet", "abcdefgh", 999n),
    ];
    expect(payingVaultFreeMinor(deployments, vaults, pays)).toBe(250_000_005n);
    expect(payingVaultFreeMinor([{ network: "base-mainnet", vault: VAULT }], [vault("base-mainnet", VAULT.toLowerCase(), 7n)], pays)).toBe(7n);
  });
  it("still counts nothing for a non-paying network, an unrecorded vault or an unread balance", () => {
    expect(payingVaultFreeMinor([{ network: " Ethereum ", vault: ` ${VAULT} ` }], [vault("ethereum", VAULT.toLowerCase(), 7n)], pays)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: " Base-Mainnet ", vault: ` ${VAULT} ` }], [vault("base-mainnet", "0x1111111111111111111111111111111111111111", 7n)], pays)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: " Base-Mainnet ", vault: ` ${VAULT} ` }], [vault("base-mainnet", VAULT.toLowerCase(), null)], pays)).toBeUndefined();
    expect(payingVaultFreeMinor([{ network: " Base-Mainnet ", vault: ` ${VAULT} ` }], undefined, pays)).toBeUndefined();
  });
});
