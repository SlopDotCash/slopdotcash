// spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, kept to the address its ask fixed"; spec/fees/cardDeposits.md, "The split ledgers are published constants, and a ledger with no contract does nothing"
import { burnAddress, feeNetworks, feeWallet } from "@repo/backend/client";
import { type CardLedger, cardDepositMinor, cardLedgerOffered, cardLedgerPublished, cardLedgers, cardProjectPart, cardSlopPart } from "../../../gen/fees__cardDeposits.ts";
import { cardDepositsOpen } from "../../../gen/frontend__feePages.ts";
import type { FeeTerms } from "./feeCalls.ts";

const zeroAddress = `0x${"0".repeat(40)}`;
const minorPerCent = 10_000;

export const cardDepositAmount = String(cardDepositMinor);
export const depositsOpen: boolean = cardDepositsOpen(cardLedgers);
export const depositsEverOpen: boolean = cardLedgers.some(cardLedgerPublished);

/** @throws {never} */
function inDollars(minor: number): string {
  const cents = Math.round(minor / minorPerCent);
  return `US$${cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)}`;
}

export const depositPrice = inDollars(cardDepositMinor);
export const projectPart = inDollars(cardProjectPart(cardDepositMinor, false));
export const slopPart = inDollars(cardSlopPart(cardDepositMinor, false));

/** @throws {never} */
export function cardFeeTerms(ledgers: ReadonlyArray<CardLedger> = cardLedgers): FeeTerms {
  const published = ledgers.filter(cardLedgerPublished);
  const networks = feeNetworks
    .filter((network) => published.some((ledger) => ledger.chain === network.network))
    .map((network) => ({ ...network, tokens: network.tokens.filter((token) => token.kind === "StableToken") }));
  const slops = feeNetworks.flatMap((network) => [network.contract, ...network.tokens.map((token) => token.address)]);
  const split = published.map((ledger) => ({ ledger: ledger.ledger, network: ledger.chain, contract: ledger.contract, feeWallet: ledger.feeWallet, offered: cardLedgerOffered(ledger) }));
  return { networks, feeWallet, burn: burnAddress, card: { ledgers: split, neverAProject: [zeroAddress, burnAddress, feeWallet, ...slops, ...split.flatMap((ledger) => [ledger.contract, ledger.feeWallet])] } };
}
