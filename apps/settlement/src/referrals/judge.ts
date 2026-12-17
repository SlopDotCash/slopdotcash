//@ backend dafny
// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"; spec/settlement/referralAccrual.md, "Filed records, first-use wallet pins and exact roots commit atomically"
import type { AccrualOutcome } from "../../gen/settlement__referralAccrual.ts";

export type StoredOutcome = "accrued" | "project_cap" | "pool_cap" | "window_closed" | "held" | "referrer_excluded" | "asset_not_eligible";

/** @throws {never} */
//@ pure
export function storedOutcome(outcome: AccrualOutcome): StoredOutcome {
  //@ ensures (outcome === "Accrued") === (\result === "accrued")
  //@ ensures (outcome === "ProjectCap") === (\result === "project_cap")
  //@ ensures (outcome === "PoolCap") === (\result === "pool_cap")
  //@ ensures (outcome === "WindowClosed") === (\result === "window_closed")
  //@ ensures (outcome === "Held") === (\result === "held")
  //@ ensures (outcome === "ReferrerExcluded") === (\result === "referrer_excluded")
  //@ ensures (outcome === "AssetNotEligible") === (\result === "asset_not_eligible")
  const key = outcome.trim().toLowerCase();
  return key === "accrued" ? "accrued"
    : key === "projectcap" ? "project_cap"
    : key === "poolcap" ? "pool_cap"
    : key === "windowclosed" ? "window_closed"
    : key === "held" ? "held"
    : key === "referrerexcluded" ? "referrer_excluded"
    : "asset_not_eligible";
}

/** @throws {never} */
export function modelOutcome(stored: StoredOutcome): AccrualOutcome {
  //@ ensures storedOutcome(\result) === stored
  const key = stored.trim().toLowerCase();
  return key === "accrued" ? "Accrued"
    : key === "project_cap" ? "ProjectCap"
    : key === "pool_cap" ? "PoolCap"
    : key === "window_closed" ? "WindowClosed"
    : key === "held" ? "Held"
    : key === "referrer_excluded" ? "ReferrerExcluded"
    : "AssetNotEligible";
}

/** @throws {never} */
//@ pure
export function countsTowardTotals(stored: StoredOutcome): boolean {
  //@ ensures \result <==> (stored === "accrued" || stored === "project_cap" || stored === "pool_cap")
  const key = stored.trim().toLowerCase();
  return key === "accrued" || key === "project_cap" || key === "pool_cap";
}

/** @throws {never} */
export function rowConsistent(stored: StoredOutcome, computed: bigint, accrued: bigint): boolean {
  //@ ensures \result <==> (0 <= accrued && accrued <= computed && (countsTowardTotals(stored) || computed === 0) && (stored !== "accrued" || accrued === computed))
  return 0n <= accrued && accrued <= computed && (countsTowardTotals(stored) || computed === 0n) && (stored.trim().toLowerCase() !== "accrued" || accrued === computed);
}
