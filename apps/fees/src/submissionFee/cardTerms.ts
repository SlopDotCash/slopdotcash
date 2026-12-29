// spec/fees/cardDeposits.md, "The split ledgers are published constants, and a ledger with no contract does nothing"; spec/fees/cardDeposits.md, "A deposit pays its row only as exactly the asked stablecoin, to the row's address, first"; spec/fees/cardDeposits.md, "A deposit is sent only as its row decided, and a kept one proves both parts"; spec/fees/cardDeposits.md, "Only Slop's part of a kept deposit is fee income, once"
import { slopDecimals, stableDecimals, tokenKind } from "../../gen/backend__submissionFeeTerms.ts";
import {
  type CardLedger,
  type CardRefusal,
  type CardShare,
  cardDepositBps,
  cardDepositMinor,
  cardDepositVerdict,
  cardLedgerPublished,
  cardLedgers,
  cardResolveAction,
  cardWhollySlops,
} from "../../gen/fees__cardDeposits.ts";
import type { DepositState, ItemOutcome, PaidBy } from "../../gen/fees__submissionFeeDeposits.ts";
import type { SplitTerms } from "./abi.ts";
import type { DepositRow } from "./codec.vibe";

export { type CardLedger, cardDepositBps, cardDepositMinor, cardLedgers };

export const cardDepositAmount = String(cardDepositMinor);

export interface CardPaidRow {
  readonly keptTo: string;
  readonly paidNetwork: string | null;
  readonly paidDepositId: number | null;
  readonly outcome: "refund_due" | "kept_due" | "refunded" | "kept" | null;
  readonly slopMicro: number | null;
}

export interface Paid {
  readonly recipient: string;
  readonly amount: string;
}

const refusalReasons: Readonly<Record<Exclude<CardRefusal, "CardNoRefusal">, string>> = {
  CardTokenNotAccepted: "token_not_accepted",
  CardTokenNotStable: "card_token_not_stable",
  CardUnknownItem: "unknown_item",
  CardWrongKeptTo: "wrong_kept_to",
  CardAmountDiffers: "card_amount_differs",
  CardAlreadyPaid: "item_already_paid",
  CardAlreadyDecided: "item_already_decided",
};

const itemOutcomes = { refund_due: "RefundDueOutcome", kept_due: "KeptDueOutcome", refunded: "RefundedOutcome", kept: "KeptOutcome" } as const satisfies Readonly<Record<string, ItemOutcome>>;

const address = /^0x[0-9a-fA-F]{40}$/u;
const wholeAmount = /^(0|[1-9][0-9]{0,38})$/u;
const basis = 10_000n;

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/** @throws {never} */
export function cardLedgerServed(card: CardLedger): boolean {
  return cardLedgerPublished(card) && address.test(card.contract) && address.test(card.feeWallet) && Number.isSafeInteger(card.startBlock);
}

/** @throws {never} */
export function cardLedgerOf(network: string, ledgers: readonly CardLedger[] = cardLedgers): CardLedger | undefined {
  return ledgers.find((each) => each.ledger === network);
}

/** @throws {never} */
export function keptLedgersOf(network: string, ledgers: readonly CardLedger[] = cardLedgers): readonly string[] {
  return [network, ...ledgers.filter((each) => each.chain === network).map((each) => each.ledger)];
}

function paidByOf(deposit: { readonly network: string; readonly depositId: number }, row: CardPaidRow | null): PaidBy {
  if (row === null || row.paidDepositId === null) return "Unpaid";
  return row.paidNetwork === deposit.network && row.paidDepositId === deposit.depositId ? "ThisDeposit" : "OtherDeposit";
}

function kindOf(card: CardLedger, deposit: { readonly token: string }) {
  return tokenKind(card.chain, deposit.token.toLowerCase());
}

/** @throws {never} */
export function cardSlopAmount(slopMicro: number | null): string | null {
  return slopMicro === null ? null : `${slopMicro}${"0".repeat(slopDecimals - stableDecimals)}`;
}

/** @throws {never} */
export function keptSlop(card: CardLedger | undefined, token: string): boolean {
  return card !== undefined && tokenKind(card.chain, token.toLowerCase()) === "SlopToken";
}

/** @throws {never} */
export function cardDepositRefusal(card: CardLedger, deposit: DepositRow, row: CardPaidRow | null): string | null {
  const verdict = cardDepositVerdict({
    kind: kindOf(card, deposit),
    slopAsked: row !== null && row.slopMicro !== null,
    rowKnown: row !== null,
    keptToMatches: row !== null && sameAddress(deposit.keptTo, row.keptTo),
    amountExact: deposit.amount === (kindOf(card, deposit) === "SlopToken" ? cardSlopAmount(row?.slopMicro ?? null) : cardDepositAmount),
    paidBy: paidByOf(deposit, row),
    decided: row !== null && row.outcome !== null,
  });
  return verdict === "CardNoRefusal" ? null : refusalReasons[verdict];
}

/** @throws {never} */
export function cardDepositSend(card: CardLedger, deposit: DepositRow, row: CardPaidRow | null): "refund" | "keep" | null {
  const action = cardResolveAction({
    resolveFacts: {
      finalized: deposit.finalizedAt !== null,
      depositState: deposit.state satisfies DepositState,
      kind: kindOf(card, deposit),
      judgement: deposit.accepted === 1 ? "Accepted" : deposit.accepted === 0 ? "Refused" : "Unjudged",
      paidByThis: paidByOf(deposit, row) === "ThisDeposit",
      itemOutcome: row === null || row.outcome === null ? "Undecided" : itemOutcomes[row.outcome],
    },
    keptToMatches: row !== null && sameAddress(deposit.keptTo, row.keptTo),
  });
  return action === "Refund" ? "refund" : action === "Keep" ? "keep" : null;
}

/** @throws {never} */
export function keptPayouts(card: CardLedger | undefined, keptTo: string, amount: string): readonly Paid[] {
  if (card === undefined || sameAddress(keptTo, card.feeWallet) || !wholeAmount.test(amount)) return [{ recipient: keptTo, amount }];
  const whole = BigInt(amount);
  const project = (whole * BigInt(cardDepositBps)) / basis;
  const parts = [{ recipient: card.feeWallet.toLowerCase(), amount: String(whole - project) }];
  return project > 0n ? [{ recipient: keptTo, amount: String(project) }, ...parts] : parts;
}

/** @throws {never} */
export function shareOf(told: number | null): CardShare {
  return told === 0 ? "ShareNotTold" : told === 1 ? "ShareTold" : "ShareUnread";
}

/** @throws {never} */
export function keptByWallet(card: CardLedger | undefined, keptTo: string, amount: string, share: CardShare): Paid {
  if (card === undefined || !wholeAmount.test(amount) || cardWhollySlops(sameAddress(keptTo, card.feeWallet), share)) return { recipient: keptTo, amount };
  const whole = BigInt(amount);
  return { recipient: card.feeWallet.toLowerCase(), amount: String(whole - (whole * BigInt(cardDepositBps)) / basis) };
}

/** @throws {never} */
export function cardContractMatches(card: CardLedger, terms: SplitTerms, resolver: string | null): boolean {
  return sameAddress(terms.feeWallet, card.feeWallet) && terms.projectBps === BigInt(cardDepositBps) && (resolver === null || sameAddress(terms.resolver, resolver));
}
