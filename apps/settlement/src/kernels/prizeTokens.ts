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
  const recorded = typeof network === "string" ? network.trim().toLowerCase().replaceAll("_", "-") : network;
  if (!Object.hasOwn(PROJECT_TOKENS, recorded)) return undefined;
  const key = recorded as PrizeNetworkKey;
  const recordedAddress = typeof address === "string" ? address.trim() : address;
  const wanted = key === "solana-mainnet" ? recordedAddress : recordedAddress.toLowerCase();
  return prizeTokensOf(key).find((token) => token.address === wanted);
}

/** @throws {never} */
export function wholePrizeTokens(count: bigint, decimals: number): bigint {
  return count * 10n ** BigInt(decimals);
}
