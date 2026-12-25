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
  // A network name is the same network however it is cased or
  // padded; "Base" used to fall through to the Ethereum origin
  // and link a Base asset to Etherscan.
  const normalized = network.trim().toLowerCase();
  return normalized === "base" || normalized === "robinhood" ? EVM_EXPLORER_ORIGIN[normalized] : EVM_EXPLORER_ORIGIN.ethereum;
}

/** @throws {never} */
export function transactionUrl(network: string, id: string | null | undefined): string | undefined {
  const normalized = network.trim().toLowerCase();
  const prefix = Object.hasOwn(TRANSACTION_PREFIX, normalized) ? TRANSACTION_PREFIX[normalized] : undefined;
  const suffix = Object.hasOwn(CLUSTER_SUFFIX, normalized) ? CLUSTER_SUFFIX[normalized] : "";
  const trimmed = id?.trim() ?? "";
  return trimmed && prefix ? `${prefix}${encodeURIComponent(trimmed)}${suffix}` : undefined;
}

/** @throws {never} */
export function assetUrl({ kind, network, address }: ExplorerAsset): string {
  if (network.trim().toLowerCase() === "solana") {
    if (kind === "native") return "https://solscan.io/";
    return address.endsWith("pump") ? `https://pump.fun/coin/${encodeURIComponent(address)}` : `https://solscan.io/token/${encodeURIComponent(address)}`;
  }
  return kind === "native" ? `${evmExplorerOrigin(network)}/` : `${evmExplorerOrigin(network)}/token/${encodeURIComponent(address)}`;
}
