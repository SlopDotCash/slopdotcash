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

/** @throws {never} */
export function evmExplorerOrigin(network: string): string {
  const key = network.trim().toLowerCase();
  return key === "base" || key === "robinhood" ? EVM_EXPLORER_ORIGIN[key] : EVM_EXPLORER_ORIGIN.ethereum;
}

/** @throws {never} */
export function transactionUrl(network: string, id: string | null | undefined): string | undefined {
  const key = network.trim().toLowerCase();
  const prefix = Object.hasOwn(TRANSACTION_PREFIX, key) ? TRANSACTION_PREFIX[key] : undefined;
  const suffix = Object.hasOwn(CLUSTER_SUFFIX, key) ? CLUSTER_SUFFIX[key] : "";
  const trimmed = id?.trim() ?? "";
  return trimmed && prefix ? `${prefix}${encodeURIComponent(trimmed)}${suffix}` : undefined;
}

/** @throws {never} */
export function assetUrl({ kind, network, address }: ExplorerAsset): string {
  const chain = network.trim().toLowerCase();
  const trimmed = address.trim();
  if (chain === "solana") {
    if (kind === "native") return "https://solscan.io/";
    return trimmed.endsWith("pump") ? `https://pump.fun/coin/${encodeURIComponent(trimmed)}` : `https://solscan.io/token/${encodeURIComponent(trimmed)}`;
  }
  return kind === "native" ? `${evmExplorerOrigin(chain)}/` : `${evmExplorerOrigin(chain)}/token/${encodeURIComponent(trimmed)}`;
}
