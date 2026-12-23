// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { type Coverage, monthsCovered, type PoolFacts } from "../../../gen/frontend__projections.ts";
import type { Deployment, FundingVault } from "../../kernels/poolFunding.ts";

const vaultKey = (network: string, vault: string) => {
  const recordedVault = vault.trim();
  return `${network.trim().toLowerCase().replace(/[ _]+/gu, "-")}\n${/^0x/iu.test(recordedVault) ? recordedVault.toLowerCase() : recordedVault}`;
};

/** @throws {never} */
export function projectCoverage({ pool, deployments, vaults, networkPays }: {
  pool: PoolFacts;
  deployments: ReadonlyArray<Deployment>;
  vaults: ReadonlyArray<FundingVault>;
  networkPays: (network: string) => boolean;
}): Coverage {
  const free = new Map(vaults.map((vault) => [vaultKey(vault.network, vault.vault), vault.freeBalance] as const));
  const recorded = new Set(deployments.filter((deployment) => networkPays(deployment.network)).map((deployment) => vaultKey(deployment.network, deployment.vault)));
  return monthsCovered(pool.monthlyPool, pool.amount, [...recorded].map((key) => {
    const balance = free.get(key) ?? null;
    return { recorded: true, read: balance !== null, free: toAmount(balance ?? 0n) };
  }));
}
