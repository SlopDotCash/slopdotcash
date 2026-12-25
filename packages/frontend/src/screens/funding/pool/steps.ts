// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"; spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
import { formatBaseUnits, fromAmount } from "@repo/settlement/kernels/amounts";
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { isChain } from "@repo/settlement/kernels/networks";
import { type FundFacts, type FundStep, missing, monthAt, nextStep, saysFunded, saysReady, targetCap, targetsNow } from "../../../../gen/frontend__fundPool.ts";
import { CHAIN_NAMES } from "../../../kernels/assetText.ts";
import type { RewardAsset } from "../../../kernels/rewardSummary.ts";
import type { SuggestedAmount } from "../vault/DepositAmount.tsx";
import { deadlineText, lockOpensText, targetPeriod } from "./facts.ts";

export type StepState = "done" | "current" | "later";

export interface ShownStep {
  readonly id: Exclude<FundStep, "StepComplete">;
  readonly label: string;
  readonly detail: string;
  readonly state: StepState;
}

export interface Told {
  readonly step: FundStep;
  readonly steps: ReadonlyArray<ShownStep>;
  readonly position: string;
  readonly deadline: string | undefined;
  readonly lockOpens: string | undefined;
  readonly ready: string | undefined;
  readonly undone: string | undefined;
  readonly funded: string | undefined;
}

const order = ["StepAmount", "StepWallet", "StepVault", "StepDeposit", "StepLock"] as const;
const labels: Readonly<Record<(typeof order)[number], string>> = { StepAmount: "Amount", StepWallet: "Wallet", StepVault: "Vault", StepDeposit: "Deposit", StepLock: "Lock" };
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

/** @throws {RangeError} */
export function monthText(period: number): string {
  return monthFormat.format(new Date(Date.UTC(Math.floor(period / 100), (period % 100) - 1, 1)));
}

/** @throws {never} */
export function networkFeeText(chain: string | undefined): string {
  if (chain === "solana") return "about 0.01 SOL";
  return chain !== undefined && isChain(chain) ? `a little ETH on ${CHAIN_NAMES[chain]}` : "a little ETH";
}

/** @throws {RangeError} */
export function suggestionsOf(facts: FundFacts, decimals: number): ReadonlyArray<SuggestedAmount> {
  return ([1, 3] as const).flatMap((months) => {
    const value = fromAmount(missing(facts, months));
    return value === 0n ? [] : [{ label: months === 1 ? "1 month" : "3 months", amount: formatBaseUnits({ value, decimals, grouping: false }) }];
  });
}

/** @throws {RangeError} */
export function toldOf({ facts, asset, nowMs, timeZone }: { readonly facts: FundFacts; readonly asset: RewardAsset | undefined; readonly nowMs: number; readonly timeZone: string }): Told {
  const step = nextStep(facts);
  const { exists, locks } = facts.vault;
  const kinds = order.filter((kind) => kind !== "StepLock" || locks);
  const at = step === "StepComplete" ? kinds.length : kinds.indexOf(step);
  const amount = (value: bigint) => (asset === undefined ? "" : `${formatBaseUnits({ value, decimals: asset.decimals })} ${asset.symbol}`);
  const target = targetPeriod(facts, nowMs);
  const month = monthText(target);
  const cap = fromAmount(targetCap(facts));
  const from = targetsNow(facts) || fromAmount(monthAt(facts, 0).cap) > 0n ? "" : `, from ${month}`;
  const short = fromAmount(missing(facts, 1));
  const details: Readonly<Record<(typeof order)[number], string>> = {
    StepAmount: cap === 0n || asset === undefined ? "How much the pool pays out each month." : `${amount(cap)} a month on ${CHAIN_NAMES[asset.network]}${from}`,
    StepWallet: exists ? "Owns the vault" : facts.walletConfirmed ? "Confirmed" : "This wallet will own the vault.",
    StepVault: exists ? "Created" : `Needs ${networkFeeText(asset?.network)} for the network fee.`,
    StepDeposit: !exists && cap === 0n ? "Goes from your wallet into the vault." : short === 0n ? `The money for ${month} is in the vault` : amount(short),
    StepLock: step === "StepComplete" ? `${month} is locked` : `Keeps the money for ${month} in the vault.`,
  };
  const lockOpens = lockOpensText(facts, nowMs, timeZone);
  return {
    step,
    steps: kinds.map((id, index) => ({ id, label: labels[id], detail: details[id], state: index < at ? "done" : index === at ? "current" : "later" })),
    position: `Step ${Math.min(at + 1, kinds.length)} of ${kinds.length}`,
    deadline: saysReady(facts) || lockOpens !== undefined ? undefined : deadlineText(facts, nowMs, timeZone),
    lockOpens,
    ready: saysReady(facts) ? `Ready for ${month}` : undefined,
    undone: saysReady(facts) && !locks && !targetsNow(facts) ? `Withdrawing before ${month} begins would undo this.` : undefined,
    funded: saysFunded(facts) ? `${monthText(periodContaining(Math.floor(nowMs / 1000)))} is funded.` : undefined,
  };
}
