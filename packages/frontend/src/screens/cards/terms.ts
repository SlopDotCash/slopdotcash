// spec/cards/payouts.md, "Payouts have their own switch, and recording sends nothing"; spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"; spec/cards/charges.md, "Consent is written before Stripe is asked, and only the author of a standing ask may save a card"; spec/cards/shares.md, "The share is 75% of what is left after Stripe's fee, and stops at $100 a month"
import {
  cardNoticeSeconds,
  cardOldRejectionCents,
  cardOldTermsVersion,
  cardRefundSeconds,
  cardRejectionCents,
  cardTermsVersion,
  maintainerTermsVersion,
  monthlyShareCents,
  pauseDisputes,
  pauseSeconds,
  payeeSettleSeconds,
  payoutCountries,
  payoutMinimumCents,
  shareBasisPoints,
  shareWaitSeconds,
} from "@repo/slopbot/client";
import { dollars, price } from "./money.ts";

const daySeconds = 86_400;
const amount = price(cardRejectionCents);
const noticeDays = cardNoticeSeconds / daySeconds;
const payer = "Rowoon Inc.";
const licensor = "Slop Cash";
const statement = "SLOP CASH* SLOPBOT";

export const cardTerms = {
  version: cardTermsVersion,
  payer,
  statement,
  amount,
  exactAmount: `US${dollars(cardRejectionCents)}`,
  oldVersion: cardOldTermsVersion,
  oldAmount: `US${dollars(cardOldRejectionCents)}`,
  noticeDays,
  refundDays: cardRefundSeconds / daySeconds,
  help: "hello@slop.cash",
  page: "/slopbot/terms",
  billing: `This service is provided by ${payer} under license from ${licensor}. Your card statement should say ${statement}.`,
} as const;

export const blockedPlaces = "Cuba, Iran, North Korea, Syria, or the Crimea, Sevastopol, Donetsk or Luhansk regions of Ukraine";

export const blockedPlace = "US sanctions law stops us from taking or making payments where you are. You can ask the maintainer to trust your account instead.";

/** @throws {never} */
export function consentTo(askedMinor: number): string {
  const most = askedMinor < cardRejectionCents ? `up to ${amount}` : amount;
  return `I agree that ${payer}, which provides this service under license from ${licensor}, may charge this card ${most} for each pull request of mine that Slopbot asked about and a maintainer closes without using it, after ${noticeDays} days' notice on that pull request. I can remove the card at any time.`;
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export const payoutPlaces = [...payoutCountries].map((code) => ({ code, name: countryNames.of(code) ?? code })).toSorted((left, right) => left.name.localeCompare(right.name));

export const cardPayoutsStarted: boolean = false;

export const maintainerTerms = {
  version: maintainerTermsVersion,
  page: "/slopbot/maintainer-terms",
  percent: shareBasisPoints / 100,
  monthlyCap: monthlyShareCents,
  waitDays: shareWaitSeconds / daySeconds,
  pauseDisputes,
  pauseDays: pauseSeconds / daySeconds,
  settleDays: payeeSettleSeconds / daySeconds,
  leastPayout: price(payoutMinimumCents),
} as const;
