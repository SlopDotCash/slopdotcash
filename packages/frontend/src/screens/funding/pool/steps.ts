// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"; spec/frontend/fundPool.md, "Only a project with a monthly pool of its own and at most one paying vault is guided"
import { formatBaseUnits, fromAmount } from "@repo/settlement/kernels/amounts";
import { type Period, periodContaining, shiftPeriod } from "@repo/settlement/kernels/calendar";
import { type FundFacts, type FundStep, missing, monthAt, monthShort, type NewVaults, nextStep, saysChecking, saysFunded, saysReady, targetCap, targetsNow, totalSteps } from "../../../../gen/frontend__fundPool.ts";
import { CHAIN_NAMES } from "../../../kernels/assetText.ts";
import type { RewardAsset } from "../../../kernels/rewardSummary.ts";
import type { SuggestedAmount } from "../vault/DepositAmount.tsx";
import { networkFeeText } from "../../../wallets/owner/networkFee.ts";
import { deadlineText, lockOpensText, stopHereText, targetPeriod } from "./facts.ts";
import type { LinkMonths } from "./sponsorLink.ts";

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
  readonly heading: string;
  readonly position: string;
  readonly deadline: string | undefined;
  readonly lockOpens: string | undefined;
  readonly ready: string | undefined;
  readonly undone: string | undefined;
  readonly thisMonth: { readonly text: string; readonly funded: boolean } | undefined;
  readonly stopHere: string | undefined;
}

const order = ["StepAmount", "StepWallet", "StepVault", "StepDeposit", "StepLock"] as const;
const labels: Readonly<Record<(typeof order)[number], string>> = { StepAmount: "Amount", StepWallet: "Wallet", StepVault: "Vault", StepDeposit: "Deposit", StepLock: "Lock" };
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

/** @throws {RangeError} */
export function monthText(period: number): string {
  return monthFormat.format(new Date(Date.UTC(Math.floor(period / 100), (period % 100) - 1, 1)));
}

/** @throws {RangeError} */
export function namesText(periods: ReadonlyArray<Period>): string {
  const names = periods.map(monthText);
  const [first, last] = [periods[0], periods.at(-1)];
  if (first === undefined || last === undefined) return "";
  if (periods.length === 1) return monthText(first);
  if (shiftPeriod(first, periods.length - 1) === last) return `${monthText(first)} to ${monthText(last)}`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** @throws {RangeError} */
export function monthsText(facts: FundFacts, months: LinkMonths, nowMs: number): string {
  const first = targetPeriod(facts, nowMs);
  const short = [0, 1, 2].filter((offset) => monthShort(facts, months, offset)).map((offset) => shiftPeriod(first, offset));
  return short.length > 0 ? namesText(short) : months === 1 ? monthText(first) : `${monthText(first)} to ${monthText(shiftPeriod(first, months - 1))}`;
}

/** @throws {RangeError} */
export function suggestionsOf(facts: FundFacts, decimals: number, nowMs: number, asked: ReadonlyArray<LinkMonths> = [1, 3]): ReadonlyArray<SuggestedAmount> {
  return asked.flatMap((months) => {
    const value = fromAmount(missing(facts, months));
    return value === 0n ? [] : [{ label: monthsText(facts, months, nowMs), amount: formatBaseUnits({ value, decimals, grouping: false }) }];
  });
}

function headingOf(step: FundStep, month: string): string {
  if (step === "StepAmount") return "Choose the monthly amount";
  if (step === "StepWallet") return "Connect your wallet";
  if (step === "StepVault") return "Create the vault";
  if (step === "StepDeposit") return `Deposit for ${month}`;
  return step === "StepLock" ? `Lock ${month}` : `Ready for ${month}`;
}

export interface TellInput {
  readonly facts: FundFacts;
  readonly asset: RewardAsset | undefined;
  readonly nowMs: number;
  readonly timeZone: string;
  readonly newVaults?: NewVaults;
}

/** @throws {RangeError} */
export function toldOf({ facts, asset, nowMs, timeZone, newVaults = "NewVaultsUnknown" }: TellInput): Told {
  const step = nextStep(facts);
  const { exists } = facts.vault;
  const total = totalSteps(exists, facts.vault.locks, newVaults);
  const locks = total === order.length;
  const kinds = order.filter((kind) => kind !== "StepLock" || locks);
  const at = step === "StepComplete" ? kinds.length : kinds.indexOf(step);
  const amount = (value: bigint) => (asset === undefined ? "" : `${formatBaseUnits({ value, decimals: asset.decimals })} ${asset.symbol}`);
  const now = targetsNow(facts);
  const month = monthText(targetPeriod(facts, nowMs));
  const running = monthText(periodContaining(Math.floor(nowMs / 1000)));
  const cap = fromAmount(targetCap(facts));
  const from = now ? `, covers ${month}` : fromAmount(monthAt(facts, 0).cap) > 0n ? "" : `, from ${month}`;
  const short = fromAmount(missing(facts, 1));
  const held = fromAmount(facts.vault.free) > 0n;
  const details: Readonly<Record<(typeof order)[number], string>> = {
    StepAmount: cap === 0n || asset === undefined ? "How much the pool pays out each month." : `${amount(cap)} a month on ${CHAIN_NAMES[asset.network]}${from}`,
    StepWallet: exists ? "Owns the vault" : facts.walletConfirmed ? "Confirmed" : "This wallet will own the vault.",
    StepVault: exists ? "Created" : `Needs ${networkFeeText(asset?.network)} for a one-time network fee.`,
    StepDeposit: !exists && cap === 0n ? "Goes from your wallet into the vault." : short === 0n ? `The money for ${month} is in the vault` : `${amount(short)}${held ? " more" : ""} for ${month}`,
    StepLock: step === "StepComplete" ? `${month} is locked` : `Keeps the money for ${month} in the vault.`,
  };
  const lockOpens = lockOpensText(facts, nowMs, timeZone);
  const checking = saysChecking(facts);
  const stopHere = lockOpens === undefined ? stopHereText(facts, nowMs, timeZone) : undefined;
  const count = `Step ${Math.min(at + 1, kinds.length)}`;
  return {
    step,
    steps: kinds.map((id, index) => ({ id, label: labels[id], detail: details[id], state: index < at ? "done" : index === at ? "current" : "later" })),
    heading: headingOf(step, month),
    position: step === "StepComplete" ? "All steps are done" : stopHere !== undefined ? `Next: ${month}` : total === 0 ? count : `${count} of ${total}`,
    deadline: step === "StepComplete" || lockOpens !== undefined ? undefined : deadlineText(facts, nowMs, timeZone, locks),
    lockOpens,
    ready: saysReady(facts) ? `When ${month} starts, the pool shows as funded and work merged that month shares it.` : undefined,
    undone: saysReady(facts) && !locks ? `Withdrawing before ${month} begins would undo this.` : undefined,
    thisMonth: saysFunded(facts) ? { text: `${running} is funded.`, funded: true } : checking ? { text: `The money is in. ${running} is being checked.`, funded: false } : undefined,
    stopHere,
  };
}
