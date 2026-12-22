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

const recordedNetwork = (network: string): string => network.trim().toLowerCase().replace(/[ _]/gu, "-");

/** @throws {never} */
export function prizeTokensOf(network: PrizeNetworkKey): ReadonlyArray<PrizeToken> {
  const recorded = recordedNetwork(network);
  if (!Object.hasOwn(PROJECT_TOKENS, recorded)) return [];
  const key = recorded as PrizeNetworkKey;
  const stable = NETWORKS[key].assets[0];
  return [{ address: stable.address, symbol: stable.symbol, decimals: stable.decimals, stablecoin: true }, ...PROJECT_TOKENS[key].map((token) => ({ ...token, stablecoin: false }))];
}

/** @throws {never} */
export function prizeTokenOf(network: string, address: string): PrizeToken | undefined {
  const recorded = recordedNetwork(network);
  if (!Object.hasOwn(PROJECT_TOKENS, recorded)) return undefined;
  const key = recorded as PrizeNetworkKey;
  const wanted = address.trim();
  return prizeTokensOf(key).find((token) => (key === "solana-mainnet" ? token.address === wanted : token.address.toLowerCase() === wanted.toLowerCase()));
}

/** @throws {never} */
export function wholePrizeTokens(count: bigint, decimals: number): bigint {
  return count * 10n ** BigInt(decimals);
}
