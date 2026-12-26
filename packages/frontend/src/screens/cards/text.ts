// spec/slopbot/cardPages.md, "Every setup action needs write access now, and a waive counts before Slopbot has said so on GitHub"; spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import type { CardRepositoryView, SavedCardView } from "./cards.vibe";
import { price } from "./money.ts";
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

type SetupPull = CardRepositoryView["pulls"][number];

const pullWords: Readonly<Record<Exclude<SetupPull["shown"], "InNotice">, string>> = {
  WaitingForCard: "Waiting for a card",
  WaitingForDecision: "Card saved, waiting for you",
  ClosedWithoutCard: "Closed, no card saved",
  ChargeSending: "Being charged",
  ChargePaid: "Charged",
  ChargeFailed: "Charge failed",
  ChargeDisputed: "Charge disputed",
  RefundComing: "Refund on its way",
  ChargeRefunded: "Refunded",
  ChargeWaived: "Waived",
  ChargeNoted: "Noted, nothing charged",
  OwesNothing: "Nothing owed",
};

/** @throws {never} */
export function pullWord(pull: SetupPull): string {
  if (pull.deposit === "sent-back") return "Deposit sent back";
  if (pull.deposit === "kept") return "Deposit kept";
  if (pull.deposit === "held") return pull.shown === "InNotice" && pull.chargesAfter !== null ? `Closed, deposit held, to be kept after ${utc(pull.chargesAfter)}` : "Deposit held, waiting for you";
  if (pull.shown !== "InNotice") return pullWords[pull.shown];
  return `Closed, ${price(pull.amountMinor)} to be charged${pull.chargesAfter === null ? "" : ` after ${utc(pull.chargesAfter)}`}`;
}

/** @throws {never} */
export function noticeWord(notice: SavedCardView["notices"][number]): string {
  const amount = `${price(notice.amountMinor)} to be charged`;
  return notice.chargesAfter === null ? `${amount} only if Slopbot finds that a maintainer closed it` : `${amount} after ${utc(notice.chargesAfter)}, unless the maintainer waives it`;
}

function dayExists(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/u.exec(value);
  if (match === null || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return daysInMonth !== undefined && day >= 1 && day <= daysInMonth;
}

/** @throws {never} */
export function cardCloseAhead(iso: string | null, nowMs: number): string | null {
  return iso !== null && dayExists(iso) && Date.parse(iso) > nowMs ? iso : null;
}
