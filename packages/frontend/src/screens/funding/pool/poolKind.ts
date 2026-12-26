// spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
import type { PoolKind } from "../../../../gen/frontend__fundPool.ts";
import { managedOf } from "../../setup/update/revision.ts";
import { deploymentsOf, fundingProjectOf } from "../vault/project.schema.ts";

export type PoolTerms = { readonly reward?: { readonly kind: string }; readonly securityBounty?: { readonly rewardMode?: string } };

/** @throws {never} */
export function poolKindOf({ reward, securityBounty }: PoolTerms): PoolKind {
  if (securityBounty?.rewardMode === "bounty-only") return "OnlyBounties";
  return reward?.kind === "monthly-pool" ? "OwnMonthlyPool" : "OutsidePrize";
}

export interface PoolStanding {
  readonly kind: PoolKind;
  readonly amountSaved: boolean;
  readonly vaultRecorded: boolean;
}

/** @throws {never} */
export function poolStandingOf(record: unknown): PoolStanding {
  const manifest = managedOf(0, record)?.manifest;
  const project = fundingProjectOf(record);
  return { kind: poolKindOf(manifest ?? {}), amountSaved: (manifest?.reward.monthlyCapMinor ?? "0") !== "0", vaultRecorded: project !== undefined && deploymentsOf(project).length > 0 };
}
