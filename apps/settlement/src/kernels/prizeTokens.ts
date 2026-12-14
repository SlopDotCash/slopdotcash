// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { NETWORKS } from "./networks.ts";

export type PrizeNetworkKey = "base-mainnet" | "robinhood-mainnet" | "solana-mainnet";

export interface PrizeToken {
  readonly address: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly stablecoin: boolean;
}

const PROJECT_TOKENS: Readonly<Record<PrizeNetworkKey, ReadonlyArray<Omit<PrizeToken, "stablecoin">>>> = {
  "base-mainnet": [],
  "robinhood-mainnet": [{ address: "0xfeb4e36fa4a2a494ff25ae4a63491e4c584a67ae", symbol: "SLOP", decimals: 18 }],
  "solana-mainnet": [],
};

/** @throws {never} */
export function prizeTokensOf(network: PrizeNetworkKey): ReadonlyArray<PrizeToken> {
  const stable = NETWORKS[network].assets[0];
  return [{ address: stable.address, symbol: stable.symbol, decimals: stable.decimals, stablecoin: true }, ...PROJECT_TOKENS[network].map((token) => ({ ...token, stablecoin: false }))];
}

/** @throws {never} */
export function prizeTokenOf(network: string, address: string): PrizeToken | undefined {
  if (!Object.hasOwn(PROJECT_TOKENS, network)) return undefined;
  const key = network as PrizeNetworkKey;
  const wanted = key === "solana-mainnet" ? address : address.toLowerCase();
  return prizeTokensOf(key).find((token) => token.address === wanted);
}

/** @throws {RangeError} */
export function wholePrizeTokens(count: bigint, decimals: number): bigint {
  if (count < 0n || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new RangeError("A whole prize amount needs a non-negative count and asset decimals from 0 to 36");
  return count * 10n ** BigInt(decimals);
}
