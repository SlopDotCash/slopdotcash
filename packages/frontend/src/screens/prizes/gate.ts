// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { reviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { reviewedPrizeFactory } from "@repo/settlement/chain/evm/prizeFactory";

export const prizeNetworks = ["base-mainnet", "robinhood-mainnet", "solana-mainnet"] as const;

export type PrizeNetwork = (typeof prizeNetworks)[number];

const recordedWord = (value: string) => value.trim().toLowerCase().replaceAll(/[\s_]+/gu, "-");

export const prizeReviewed = (network: string): boolean => {
  const recorded = recordedWord(network);
  return recorded === "solana-mainnet" ? reviewedSolanaPrizeProgram(recorded) !== undefined : reviewedPrizeFactory(recorded) !== undefined;
};

export function openPrizeNetworks(): ReadonlyArray<PrizeNetwork> {
  return prizeNetworks.filter(prizeReviewed);
}

export function prizesOpen(): boolean {
  return openPrizeNetworks().length > 0;
}

export const solanaPrizesOpen = () => openPrizeNetworks().includes("solana-mainnet");
