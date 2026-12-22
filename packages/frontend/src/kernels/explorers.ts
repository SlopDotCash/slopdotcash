// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import type { Chain } from "@repo/settlement/kernels/networks";
import type { AssetKind } from "./assetText.ts";

export interface ExplorerAsset {
  readonly kind: AssetKind;
  readonly network: Chain;
  readonly address: string;
}

const EVM_EXPLORER_ORIGIN = Object.freeze({
  base: "https://basescan.org",
  robinhood: "https://robinhoodchain.blockscout.com",
  ethereum: "https://etherscan.io",
} as const satisfies Record<Exclude<Chain, "solana">, string>);

const TRANSACTION_PREFIX: Readonly<Record<string, string>> = Object.freeze({
  "base-sepolia": "https://sepolia.basescan.org/tx/",
  "base-mainnet": `${EVM_EXPLORER_ORIGIN.base}/tx/`,
  "solana-mainnet": "https://explorer.solana.com/tx/",
  "solana-devnet": "https://explorer.solana.com/tx/",
  "solana-testnet": "https://explorer.solana.com/tx/",
  ethereum: `${EVM_EXPLORER_ORIGIN.ethereum}/tx/`,
  "ethereum-sepolia": "https://sepolia.etherscan.io/tx/",
  "robinhood-mainnet": `${EVM_EXPLORER_ORIGIN.robinhood}/tx/`,
  "robinhood-testnet": "https://explorer.testnet.chain.robinhood.com/tx/",
});

const CLUSTER_SUFFIX: Readonly<Record<string, string>> = Object.freeze({
  "solana-devnet": "?cluster=devnet",
  "solana-testnet": "?cluster=testnet",
});

const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]/gu, "-");

/** @throws {never} */
export function evmExplorerOrigin(network: string): string {
  const recorded = recordedName(network);
  return recorded === "base" || recorded === "robinhood" ? EVM_EXPLORER_ORIGIN[recorded] : EVM_EXPLORER_ORIGIN.ethereum;
}

/** @throws {never} */
export function transactionUrl(network: string, id: string | null | undefined): string | undefined {
  const recorded = recordedName(network);
  const prefix = Object.hasOwn(TRANSACTION_PREFIX, recorded) ? TRANSACTION_PREFIX[recorded] : undefined;
  const suffix = Object.hasOwn(CLUSTER_SUFFIX, recorded) ? CLUSTER_SUFFIX[recorded] : "";
  const trimmed = id?.trim() ?? "";
  return trimmed && prefix ? `${prefix}${encodeURIComponent(trimmed)}${suffix}` : undefined;
}

/** @throws {never} */
export function assetUrl({ kind, network, address }: ExplorerAsset): string {
  const recordedKind = recordedName(kind);
  const recordedNetwork = recordedName(network);
  const recordedAddress = address.trim();
  if (recordedNetwork === "solana") {
    if (recordedKind === "native") return "https://solscan.io/";
    return recordedAddress.endsWith("pump") ? `https://pump.fun/coin/${encodeURIComponent(recordedAddress)}` : `https://solscan.io/token/${encodeURIComponent(recordedAddress)}`;
  }
  return recordedKind === "native" ? `${evmExplorerOrigin(recordedNetwork)}/` : `${evmExplorerOrigin(recordedNetwork)}/token/${encodeURIComponent(recordedAddress)}`;
}
