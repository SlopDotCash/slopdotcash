// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { type Coverage, monthsCovered, type PoolFacts } from "../../../gen/frontend__projections.ts";
import type { Deployment, FundingVault } from "../../kernels/poolFunding.ts";

const recordedNetwork = (network: string) => network.trim().toLowerCase();
const recordedVault = (vault: string) => {
  const recorded = vault.trim();
  return /^0x/iu.test(recorded) ? recorded.toLowerCase() : recorded;
};
const vaultKey = (network: string, vault: string) => `${recordedNetwork(network)}\n${recordedVault(vault)}`;

/** @throws {never} */
export function projectCoverage({ pool, deployments, vaults, networkPays }: {
  pool: PoolFacts;
  deployments: ReadonlyArray<Deployment>;
  vaults: ReadonlyArray<FundingVault>;
  networkPays: (network: string) => boolean;
}): Coverage {
  const free = new Map(vaults.filter((vault) => recordedNetwork(vault.network) !== "" && recordedVault(vault.vault) !== "").map((vault) => [vaultKey(vault.network, vault.vault), vault.freeBalance] as const));
  const recorded = new Set(deployments.filter((deployment) => recordedNetwork(deployment.network) !== "" && recordedVault(deployment.vault) !== "" && networkPays(recordedNetwork(deployment.network))).map((deployment) => vaultKey(deployment.network, deployment.vault)));
  return monthsCovered(pool.monthlyPool, pool.amount, [...recorded].map((key) => {
    const balance = free.get(key) ?? null;
    return { recorded: true, read: balance !== null, free: toAmount(balance ?? 0n) };
  }));
}
