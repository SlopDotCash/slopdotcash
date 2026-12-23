// spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"; spec/cards/charges.md, "Consent is written before Stripe is asked, and only the author of a standing ask may save a card"
import { cardNoticeSeconds, cardRefundSeconds, cardRejectionCents, cardTermsVersion } from "@repo/slopbot/client";

const daySeconds = 86_400;
const amount = `$${cardRejectionCents / 100}`;
const noticeDays = cardNoticeSeconds / daySeconds;
const payer = "Rowoon Inc.";
const licensor = "Slop Cash";
const statement = "SLOP CASH* SLOPBOT";

export const cardTerms = {
  version: cardTermsVersion,
  payer,
  statement,
  amount,
  noticeDays,
  refundDays: cardRefundSeconds / daySeconds,
  help: "hello@slop.cash",
  page: "/slopbot/terms",
  billing: `This service is provided by ${payer} under license from ${licensor}. Your card statement should say ${statement}.`,
  consent: `I agree that ${payer}, which provides this service under license from ${licensor}, may charge this card ${amount} for each pull request of mine that Slopbot asked about and a maintainer closes without using it, after ${noticeDays} days' notice on that pull request. I can remove the card at any time.`,
} as const;
