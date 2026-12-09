// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"
import { reviewedPrizeFactory } from "@repo/settlement/chain/evm/prizeFactory";

export const prizeNetworks = ["base-mainnet", "robinhood-mainnet"] as const;

export type PrizeNetwork = (typeof prizeNetworks)[number];

export function openPrizeNetworks(): ReadonlyArray<PrizeNetwork> {
  return prizeNetworks.filter((network) => reviewedPrizeFactory(network) !== undefined);
}

export function prizesOpen(): boolean {
  return openPrizeNetworks().length > 0;
}
