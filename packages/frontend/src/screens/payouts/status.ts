// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"; spec/frontend/walletConsent.md, "A member chooses public reuse once for the confirmed wallet on each signed network"
import type { AccountMonthlyAward, AccountPayment, PaymentsAccount, UnreservedAwardState } from "@repo/settlement/client";
import { isNetworkKey } from "@repo/settlement/kernels/networks";
import type { StatusProps } from "@repo/ui";
import { automaticWalletPresentation, type AwardFacts, paymentPresentation, settlementDisplay } from "../../../gen/frontend__projections.ts";
import { CHAIN_NAMES } from "../../kernels/assetText.ts";

export type Presentation = StatusProps["presentation"];

const approved: AwardFacts = { decision: "ApprovedAward", funding: "Funded", wallet: true, scheduled: false, held: false, submitted: false, exactFinality: false };

const unreserved: Readonly<Record<UnreservedAwardState, AwardFacts>> = {
  underfunded: { ...approved, funding: "Underfunded" },
  "awaiting-reservation": approved,
  conflict: { ...approved, held: true },
};

const unreservedTitles: Readonly<Record<UnreservedAwardState, string>> = {
  underfunded: "Approved, underfunded",
  "awaiting-reservation": "Approved, awaiting reservation",
  conflict: "Approved, conflict: cannot be reserved",
};

/** @throws {never} */
export function paymentFacts(payment: Pick<AccountPayment, "deliveryState" | "state" | "transactionId">): AwardFacts {
  const finalized = payment.deliveryState === "paid" && payment.state === "paid" && payment.transactionId !== null && payment.transactionId.replace(/[\s\p{Cf}]/gu, "") !== "";
  return {
    ...approved,
    wallet: payment.deliveryState !== "needs_wallet",
    held: payment.deliveryState === "held",
    submitted: payment.deliveryState === "submitted" || (payment.deliveryState === "paid" && !finalized),
    exactFinality: finalized,
  };
}

function presented(facts: AwardFacts): Presentation {
  return paymentPresentation(settlementDisplay(facts));
}

/** @throws {never} */
export function paymentStatus(payment: Pick<AccountPayment, "deliveryState" | "state" | "transactionId">): Presentation {
  return presented(paymentFacts(payment));
}

function recordedWord(value: string): string {
  return value.trim().toLowerCase();
}

/** @throws {never} */
export function paymentRowStatus(payment: AccountPayment, wallets: PaymentsAccount["wallets"]): { status: Presentation; statusTitle?: string; statusHref?: string } {
  const deliveryState = recordedWord(payment.deliveryState);
  const state = recordedWord(payment.state);
  const chain = recordedWord(payment.chain);
  const status = paymentStatus({ ...payment, deliveryState: deliveryState as AccountPayment["deliveryState"], state: state as AccountPayment["state"] });
  if (deliveryState !== "needs_wallet") return { status };
  if (typeof payment.walletAuthorization === "string" && recordedWord(payment.walletAuthorization) === "automatic-v1" && state === "reserved" && typeof payment.vault === "string" && payment.vault.trim() !== "" && isNetworkKey(recordedWord(payment.network))) {
    const claim = wallets.find((wallet) => recordedWord(wallet.chain) === chain && wallet.authorized);
    if (claim) return { status: automaticWalletPresentation(claim.publicReuse === true) };
  }
  return { status, statusTitle: `Awaiting wallet: add or confirm your ${CHAIN_NAMES[chain as keyof typeof CHAIN_NAMES]} wallet`, statusHref: "/account#wallets" };
}

/** @throws {never} */
export function awardStatus(award: Pick<AccountMonthlyAward, "state">): { readonly presentation: Presentation; readonly title: string } {
  return { presentation: presented(unreserved[award.state]), title: unreservedTitles[award.state] };
}

export const receivedStatus: Presentation = { tone: "Positive", icon: "Check", label: "Received" };

const cycleMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC", year: "numeric" });

/** @throws {RangeError} */
export function formatCycleMonth(period: string): string {
  return cycleMonth.format(new Date(`${period.trim()}-01T00:00:00.000Z`));
}
