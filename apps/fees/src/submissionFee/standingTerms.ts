// spec/fees/submissionFeeStandingDeposits.md, "A standing deposit pays its row only as burned SLOP on the standing ledger"; spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"; spec/fees/cardDeposits.md, "The split ledgers are published constants, and a ledger with no contract does nothing"
import { keccak_256 } from "@noble/hashes/sha3.js";
import { burnAddress, tokenKind } from "../../gen/backend__submissionFeeTerms.ts";
import { cardLedgers } from "../../gen/fees__cardDeposits.ts";
import type { DepositState, ItemOutcome, Judgement, PaidBy } from "../../gen/fees__submissionFeeDeposits.ts";
import {
  type StandingRefusal,
  standingDepositContract,
  standingDepositLedger,
  standingDepositNetwork,
  standingDepositStartBlock,
  standingDepositUsdMinor,
  standingDepositVerdict,
  standingResolveAction as generatedStandingResolveAction,
} from "../../gen/fees__submissionFeeStandingDeposits.ts";

export const STANDING_DEPOSIT_NETWORK = standingDepositNetwork;
export const STANDING_DEPOSIT_LEDGER = standingDepositLedger;
export const STANDING_DEPOSIT_CONTRACT = standingDepositContract;
export const STANDING_DEPOSIT_START_BLOCK = standingDepositStartBlock;
export const STANDING_DEPOSIT_USD_MINOR = String(standingDepositUsdMinor);
export const STANDING_DEPOSIT_COVER_LIMIT = 50;

const SLOP_DECIMALS = 18n;
const STABLE_DECIMALS = 6n;
const ONE_SLOP = 10n ** SLOP_DECIMALS;
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/u;
const AMOUNT_PATTERN = /^(0|[1-9][0-9]{0,38})$/u;
const RATE_PATTERN = /^([0-9]+)(?:\.([0-9]+))?$/u;
const UINT64_MAX = (1n << 64n) - 1n;

export interface StandingRow {
  readonly id: string;
  readonly item: string;
  readonly slopAmount: string;
  readonly cancelledAt: string | null;
  readonly paidNetwork: string | null;
  readonly paidDepositId: number | null;
  readonly outcome: string | null;
}

export type StandingDepositRefusal =
  | "unknown_item"
  | "token_not_accepted"
  | "standing_wrong_ledger"
  | "standing_token_not_slop"
  | "wrong_kept_to"
  | "standing_cancelled"
  | "standing_amount_invalid"
  | "amount_below_due"
  | "item_already_paid"
  | "item_already_decided";

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/** @throws {never} */
export function chainOf(network: string): string {
  return network === STANDING_DEPOSIT_LEDGER ? STANDING_DEPOSIT_NETWORK : cardLedgers.find((each) => each.ledger === network)?.chain ?? network;
}

function uint64Of(value: number): bigint | undefined {
  if (!Number.isSafeInteger(value) || value <= 0) return undefined;
  const big = BigInt(value);
  return big <= UINT64_MAX ? big : undefined;
}

/** @throws {never} */
export function standingDepositItem(githubId: number, round: number): string | undefined {
  const account = uint64Of(githubId);
  const sequence = uint64Of(round);
  if (account === undefined || sequence === undefined) return undefined;
  const tag = new TextEncoder().encode("slop-standing-v1");
  const packed = new Uint8Array(tag.length + 16);
  packed.set(tag, 0);
  const view = new DataView(packed.buffer);
  view.setBigUint64(tag.length, account, false);
  view.setBigUint64(tag.length + 8, sequence, false);
  return `0x${[...keccak_256(packed)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function scaledRate(slopPerUsd: string): bigint | undefined {
  const trimmed = slopPerUsd.trim();
  const match = RATE_PATTERN.exec(trimmed);
  if (match === null) return undefined;
  const whole = match[1] ?? "0";
  const fraction = (match[2] ?? "").slice(0, 18).padEnd(18, "0");
  const scaled = BigInt(whole) * ONE_SLOP + BigInt(fraction);
  return scaled > 0n ? scaled : undefined;
}

/** @throws {never} */
export function standingDepositAmount(slopPerUsd: string): string | undefined {
  const rate = scaledRate(slopPerUsd);
  if (rate === undefined) return undefined;
  const numerator = BigInt(STANDING_DEPOSIT_USD_MINOR) * rate;
  const denominator = 10n ** STABLE_DECIMALS * ONE_SLOP;
  const whole = (numerator + denominator - 1n) / denominator;
  return (whole * ONE_SLOP).toString();
}

/** @throws {never} */
export function standingDepositDeployed(
  contract: string | null = STANDING_DEPOSIT_CONTRACT,
  startBlock: number | null = STANDING_DEPOSIT_START_BLOCK,
): boolean {
  return typeof contract === "string" && ADDRESS_PATTERN.test(contract) && typeof startBlock === "number" && Number.isSafeInteger(startBlock) && startBlock >= 0;
}

const refusalReasons: Readonly<Record<Exclude<StandingRefusal, "StandingNoRefusal">, StandingDepositRefusal>> = {
  StandingTokenNotAccepted: "token_not_accepted",
  StandingWrongLedger: "standing_wrong_ledger",
  StandingTokenNotSlop: "standing_token_not_slop",
  StandingWrongKeptTo: "wrong_kept_to",
  StandingUnknownItem: "unknown_item",
  StandingCancelled: "standing_cancelled",
  StandingAmountInvalid: "standing_amount_invalid",
  StandingAmountBelowDue: "amount_below_due",
  StandingAlreadyPaid: "item_already_paid",
  StandingAlreadyDecided: "item_already_decided",
};

const depositStates: Readonly<Record<string, DepositState>> = {
  open: "Open",
  refund_due: "RefundDue",
  kept_due: "KeptDue",
  refunded: "Refunded",
  kept: "Kept",
  reclaimed: "Reclaimed",
};

const itemOutcomes: Readonly<Record<string, ItemOutcome>> = {
  refund_due: "RefundDueOutcome",
  kept_due: "KeptDueOutcome",
  refunded: "RefundedOutcome",
  kept: "KeptOutcome",
};

/** @throws {never} */
export function standingDepositCounts(
  network: string,
  deposit: {
    readonly depositId: number;
    readonly token: string;
    readonly amount: string;
    readonly keptTo: string;
  },
  row: StandingRow | null,
): { readonly accepted: true; readonly due: string } | { readonly accepted: false; readonly reason: StandingDepositRefusal } {
  const kind = tokenKind(chainOf(network), deposit.token.toLowerCase());
  const amountValid = row !== null && AMOUNT_PATTERN.test(row.slopAmount) && BigInt(row.slopAmount) > 0n;
  const due = amountValid && row !== null ? BigInt(row.slopAmount) : 0n;
  const paidAtLeastDue = amountValid && AMOUNT_PATTERN.test(deposit.amount) && BigInt(deposit.amount) >= due;
  const paidBy: PaidBy = row === null || row.paidDepositId === null
    ? "Unpaid"
    : row.paidNetwork === network && row.paidDepositId === deposit.depositId ? "ThisDeposit" : "OtherDeposit";
  const verdict = standingDepositVerdict({
    kind,
    standingLedger: network === STANDING_DEPOSIT_LEDGER,
    keptToBurn: sameAddress(deposit.keptTo, burnAddress),
    rowKnown: row !== null,
    cancelled: row !== null && row.cancelledAt !== null,
    amountValid,
    paidAtLeastDue,
    paidBy,
    decided: row !== null && row.outcome !== null,
  });
  if (verdict !== "StandingNoRefusal") return { accepted: false, reason: refusalReasons[verdict] };
  return { accepted: true, due: due.toString() };
}

/** @throws {never} */
export function standingResolveAction(
  network: string,
  deposit: {
    readonly depositId: number;
    readonly token: string;
    readonly keptTo: string;
    readonly finalizedAt: string | null;
    readonly state: string;
    readonly accepted: number | null;
  },
  row: StandingRow | null,
): "refund" | "keep" | null {
  const depositState = depositStates[deposit.state];
  if (depositState === undefined) return null;
  const kind = tokenKind(chainOf(network), deposit.token.toLowerCase());
  const judgement: Judgement = deposit.accepted === 1 ? "Accepted" : deposit.accepted === 0 ? "Refused" : "Unjudged";
  const paidByThis = row !== null && row.paidNetwork === network && row.paidDepositId === deposit.depositId;
  const itemOutcome: ItemOutcome = row !== null && row.outcome !== null ? itemOutcomes[row.outcome] ?? "Undecided" : "Undecided";
  const action = generatedStandingResolveAction({
    resolveFacts: {
      finalized: deposit.finalizedAt !== null,
      depositState,
      kind,
      judgement,
      paidByThis,
      itemOutcome,
    },
    standingLedger: network === STANDING_DEPOSIT_LEDGER,
    keptToBurn: sameAddress(deposit.keptTo, burnAddress),
  });
  if (action === "Refund") return "refund";
  if (action === "Keep") return "keep";
  return null;
}
