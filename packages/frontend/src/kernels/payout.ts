// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"; spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"; spec/settlement/money.md, "Each fee rate is named once"
import { MAX_BASE_UNITS } from "@repo/settlement/kernels/amounts";
import { bountyFeeBase, ordinaryFeeBase, privateSplitPossibleBase } from "@repo/settlement/kernels/fees";

export type PayoutPolicy = "ordinary" | "security-bounty";

/** @throws {never} */
export function payoutFee({ gross, policy, maximum = MAX_BASE_UNITS }: { gross: bigint; policy: PayoutPolicy; maximum?: bigint }): bigint | undefined {
  if (gross <= 0n || gross > maximum) return undefined;
  if (policy === "ordinary") return ordinaryFeeBase(gross);
  return privateSplitPossibleBase(gross) ? bountyFeeBase(gross) : undefined;
}

const recordedPolicy = (policy: string): string => policy.trim().toLowerCase().replace(/[ _]+/gu, "-");

/** @throws {never} */
export function payoutFeeForRecorded({ gross, policy, maximum }: { gross: bigint; policy: string; maximum?: bigint }): bigint | undefined {
  const recorded = recordedPolicy(policy);
  if (recorded !== "ordinary" && recorded !== "security-bounty") return undefined;
  return payoutFee({ gross, policy: recorded, ...(maximum === undefined ? {} : { maximum }) });
}
