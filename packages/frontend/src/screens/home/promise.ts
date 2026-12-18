// spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { type Coverage, monthsCovered, type PoolFacts, type PromiseFacts } from "../../../gen/frontend__projections.ts";
import type { Deployment, FundingVault } from "../../kernels/poolFunding.ts";
import { promiseFacts } from "../../kernels/poolPromise.ts";

const vaultKey = (network: string, vault: string) => `${network}\n${/^0x/iu.test(vault) ? vault.toLowerCase() : vault}`;

const vaultRead = (vault: FundingVault) => vault.freeBalance !== null || (vault.openPledgedGross !== undefined && vault.openPledgedGross !== null);

/** @throws {never} */
export function projectPromise({ pool, honorSystem, deployments, vaults, networkPays }: {
  pool: PoolFacts;
  honorSystem: boolean;
  deployments: ReadonlyArray<Deployment>;
  vaults: ReadonlyArray<FundingVault>;
  networkPays: (network: string) => boolean;
}): PromiseFacts {
  const read = new Set(vaults.filter(vaultRead).map((vault) => vaultKey(vault.network, vault.vault)));
  const recorded = new Set(deployments.filter((deployment) => networkPays(deployment.network)).map((deployment) => vaultKey(deployment.network, deployment.vault)));
  return promiseFacts(pool, honorSystem, [...recorded].map((key) => read.has(key)));
}

/** @throws {never} */
export function projectCoverage({ pool, deployments, vaults, networkPays }: {
  pool: PoolFacts;
  deployments: ReadonlyArray<Deployment>;
  vaults: ReadonlyArray<FundingVault>;
  networkPays: (network: string) => boolean;
}): Coverage {
  const free = new Map<string, bigint | null>();
  for (const vault of vaults) {
    const key = vaultKey(vault.network, vault.vault);
    if ((free.get(key) ?? null) === null) free.set(key, vault.freeBalance);
  }
  const recorded = new Set(deployments.filter((deployment) => networkPays(deployment.network)).map((deployment) => vaultKey(deployment.network, deployment.vault)));
  return monthsCovered(pool.monthlyPool, pool.amount, [...recorded].map((key) => {
    const balance = free.get(key) ?? null;
    return { recorded: true, read: balance !== null, free: toAmount(balance ?? 0n) };
  }));
}

/** @throws {never} */
export function noPromise(pool: PoolFacts): PromiseFacts {
  return { pool, honorSystem: false, vaultUnread: false };
}
