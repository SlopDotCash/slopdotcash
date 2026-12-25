// spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
import type { PoolKind } from "../../../../gen/frontend__fundPool.ts";

export type PoolTerms = { readonly reward?: { readonly kind: string }; readonly securityBounty?: { readonly rewardMode?: string } };

/** @throws {never} */
export function poolKindOf({ reward, securityBounty }: PoolTerms): PoolKind {
  if (securityBounty?.rewardMode === "bounty-only") return "OnlyBounties";
  return reward?.kind === "monthly-pool" ? "OwnMonthlyPool" : "OutsidePrize";
}
