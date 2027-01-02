// spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"; spec/slopbot/cardDeposits.md, "A deposit is kept only after a seven-day notice of its own"
import { monthlyShareCents } from "@repo/slopbot/client";
import { cardDepositBps } from "../../../gen/fees__cardDeposits.ts";
import { depositNoticeDays, depositReclaimDays, depositUndecidedDays } from "../../../gen/frontend__feePages.ts";
import { depositPrice, projectPart, slopPart } from "../../wallets/fee/cardTerms.ts";

export const depositTerms = {
  version: "2027-01-02",
  page: "/slopbot/deposit-terms",
  help: "hello@slop.cash",
  price: depositPrice,
  projectPart,
  slopPart,
  percent: cardDepositBps / 100,
  noticeDays: depositNoticeDays,
  undecidedDays: depositUndecidedDays,
  reclaimDays: depositReclaimDays,
  monthlyLimit: `US$${String(monthlyShareCents / 100)}`,
} as const;
