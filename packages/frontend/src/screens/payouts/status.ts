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
const recordedUnderscore = (value: string) => value.trim().toLowerCase().replaceAll(/[-\s]+/gu, "_");
const recordedHyphen = (value: string) => value.trim().toLowerCase().replaceAll(/[\s_]+/gu, "-");

export function paymentFacts(payment: Pick<AccountPayment, "deliveryState" | "state" | "transactionId">): AwardFacts {
  const delivery = recordedUnderscore(payment.deliveryState);
  const finalized = delivery === "paid" && recordedUnderscore(payment.state) === "paid" && payment.transactionId !== null && payment.transactionId.replace(/[\s\p{Cf}]/gu, "") !== "";
  return {
    ...approved,
    wallet: delivery !== "needs_wallet",
    held: delivery === "held",
    submitted: delivery === "submitted" || (delivery === "paid" && !finalized),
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

/** @throws {never} */
export function paymentRowStatus(payment: AccountPayment, wallets: PaymentsAccount["wallets"]): { status: Presentation; statusTitle?: string; statusHref?: string } {
  const status = paymentStatus(payment);
  if (recordedUnderscore(payment.deliveryState) !== "needs_wallet") return { status };
  if (recordedHyphen(payment.walletAuthorization) === "automatic-v1" && recordedUnderscore(payment.state) === "reserved" && payment.vault !== "" && isNetworkKey(recordedHyphen(payment.network))) {
    const claim = wallets.find((wallet) => recordedUnderscore(wallet.chain) === recordedUnderscore(payment.chain) && wallet.authorized);
    if (claim) return { status: automaticWalletPresentation(claim.publicReuse === true) };
  }
  const chainName = CHAIN_NAMES[recordedUnderscore(payment.chain) as keyof typeof CHAIN_NAMES] ?? payment.chain;
  return { status, statusTitle: `Awaiting wallet: add or confirm your ${chainName} wallet`, statusHref: "/account#wallets" };
}

/** @throws {never} */
export function awardStatus(award: Pick<AccountMonthlyAward, "state">): { readonly presentation: Presentation; readonly title: string } {
  const state = recordedHyphen(award.state) as UnreservedAwardState;
  return { presentation: presented(unreserved[state]), title: unreservedTitles[state] };
}

export const receivedStatus: Presentation = { tone: "Positive", icon: "Check", label: "Received" };

const cycleMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC", year: "numeric" });

/** @throws {RangeError} */
export function formatCycleMonth(period: string): string {
  return cycleMonth.format(new Date(`${period}-01T00:00:00.000Z`));
}
