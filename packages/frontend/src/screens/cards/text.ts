// spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"; spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import type { CardRepositoryView, SavedCardView } from "./cards.vibe";
import { cardTerms } from "./terms.ts";

const format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** @throws {never} */
export function utc(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${format.format(at)} UTC`;
}

/** @throws {never} */
export function pullUrl(repository: string, number: number): string {
  return `https://github.com/${repository}/pull/${String(number)}`;
}

/** @throws {never} */
export function dollars(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

export const chargeWords: Readonly<Record<SavedCardView["charges"][number]["state"], string>> = {
  sending: "Being charged",
  paid: "Charged",
  failed: "Charge failed",
  refunded: "Refunded",
  disputed: "Disputed",
};

export const refundWords: Readonly<Record<SavedCardView["refund"], string>> = {
  available: `You can get your first charge back once, within ${String(cardTerms.refundDays)} days.`,
  none: "",
  "too-late": `A refund is open for ${String(cardTerms.refundDays)} days after your first charge, and that time has passed.`,
  "already-asked": "You asked for your first charge back. It returns to the same card.",
};

/** @throws {never} */
export function refundText(state: string): string {
  const key = state.trim().toLowerCase().replaceAll(/[\s_]+/gu, "-") as SavedCardView["refund"];
  return refundWords[key] ?? "";
}

export const pullWords: Readonly<Record<CardRepositoryView["pulls"][number]["shown"], string>> = {
  WaitingForCard: "Waiting for a card",
  WaitingForDecision: "Card saved, waiting for you",
  ClosedWithoutCard: "Closed, no card saved",
  InNotice: `Closed, ${cardTerms.amount} to be charged`,
  ChargeSending: "Being charged",
  ChargePaid: `${cardTerms.amount} charged`,
  ChargeFailed: "Charge failed",
  ChargeDisputed: "Charge disputed",
  RefundComing: "Refund on its way",
  ChargeRefunded: "Refunded",
  ChargeWaived: "Waived",
  ChargeNoted: "Noted, nothing charged",
  OwesNothing: "Nothing owed",
};
