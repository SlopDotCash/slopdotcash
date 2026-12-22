// spec/frontend/presentation.md, "Project tokens have one dollar prefix while native and approved stablecoin tickers have none"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { type Chain, EVM_NATIVE_ASSET, EVM_ROUTER_NATIVE_ASSET, isNetworkKey, type Network, type NetworkKey, NETWORKS, SOLANA_NATIVE_ASSET } from "@repo/settlement/kernels/networks";
import { type DecodedTicker, displayTicker, type TickerKind, type TickerView } from "../../gen/frontend__presentation.ts";

export type AssetKind = "native" | "stablecoin" | "token";

export interface AssetTicker {
  readonly kind: AssetKind;
  readonly symbol: string;
}

export interface RewardAmountAsset extends AssetTicker {
  readonly decimals: number;
}

export interface NamedRewardAsset extends RewardAmountAsset {
  readonly network: Chain;
  readonly address: string;
}

export interface PaymentAsset {
  readonly network: string;
  readonly assetAddress: string;
  readonly assetDecimals: number;
}

export interface PoolCommitment {
  readonly committedMinor: bigint;
  readonly fundingState: "pledged" | "committed";
  readonly monthlyCapDisplay: string;
}

const tickerKinds = { native: "NativeCoin", stablecoin: "ApprovedStablecoin", token: "ProjectToken" } as const satisfies Record<AssetKind, TickerKind>;

export const CHAIN_NAMES = Object.freeze({
  base: "Base",
  ethereum: "Ethereum",
  robinhood: "Robinhood Chain",
  solana: "Solana",
} as const satisfies Record<Chain, string>);

export const MAINNETS = Object.freeze({
  base: "base-mainnet",
  ethereum: "ethereum",
  robinhood: "robinhood-mainnet",
  solana: "solana-mainnet",
} as const satisfies Record<Chain, NetworkKey>);

export const SLOP_TOKEN = "0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE";

interface ListedAsset extends AssetTicker {
  readonly address: string;
  readonly decimals: number;
}

const NETWORK_LABELS: Readonly<Record<string, string>> = Object.freeze({
  "base-mainnet": "Base",
  "base-sepolia": "Base Sepolia (test)",
  "solana-mainnet": "Solana",
  "solana-devnet": "Solana Devnet (test)",
  "solana-testnet": "Solana Testnet (test)",
  "robinhood-mainnet": "Robinhood Chain",
  "robinhood-testnet": "Robinhood Chain Testnet (test)",
  ethereum: "Ethereum",
  "ethereum-sepolia": "Ethereum Sepolia (test)",
  anvil: "Local EVM test",
});

const recordedName = (name: string): string => name.trim().toLowerCase().replace(/[ _]/gu, "-");
const recordedText = (text: string): string => text.trim();
const recordedKind = (kind: string): AssetKind => {
  const recorded = recordedName(kind);
  return recorded === "native" || recorded === "stablecoin" ? recorded : "token";
};

/** @throws {never} */
export function networkLabel(network: string): string {
  const recorded = recordedName(network);
  return Object.hasOwn(NETWORK_LABELS, recorded) ? NETWORK_LABELS[recorded] : recordedText(network);
}

/** @throws {never} */
export function decodedTicker(rawSymbol: string): DecodedTicker {
  const symbol = recordedText(rawSymbol);
  const body = symbol.replace(/^\$+/u, "");
  return { canonicalSymbol: symbol, leadingDollars: symbol.length - body.length, body: Array.from(body) };
}

/** @throws {never} */
export function tickerOf({ kind, symbol }: AssetTicker): TickerView {
  return displayTicker(tickerKinds[recordedKind(kind)], decodedTicker(symbol));
}

/** @throws {never} */
export function tickerText({ available, prefixDollars, body }: TickerView): string | undefined {
  return available ? "$".repeat(prefixDollars) + body.join("") : undefined;
}

/** @throws {never} */
export function assetSymbol(asset: AssetTicker): string | undefined {
  return tickerText(tickerOf(asset));
}

/** @throws {RangeError} */
export function formatRewardMinor(minor: bigint, asset?: RewardAmountAsset): string {
  const amount = formatBaseUnits({ value: minor, decimals: asset?.decimals ?? 6 });
  if (!asset || recordedKind(asset.kind) === "stablecoin") return `$${amount}`;
  const ticker = assetSymbol(asset);
  return ticker === undefined ? amount : `${amount} ${ticker}`;
}

/** @throws {never} */
export function formatRewardCapDisplay(display: string, asset?: AssetTicker): string {
  const ticker = asset && recordedKind(asset.kind) !== "stablecoin" ? assetSymbol(asset) : undefined;
  const trimmed = recordedText(display);
  if (ticker === undefined) return trimmed;
  return /\S\s+\S+$/u.test(trimmed) ? trimmed.replace(/\S+$/u, () => ticker) : trimmed;
}

/** @throws {never} */
export function monthlyPoolUnfunded({ committedMinor, fundingState }: Pick<PoolCommitment, "committedMinor" | "fundingState">): boolean {
  return recordedName(fundingState) !== "committed" || committedMinor === 0n;
}

/** @throws {RangeError} */
export function monthlyPoolLabel(reward: PoolCommitment, asset?: RewardAmountAsset): string {
  const cap = formatRewardCapDisplay(reward.monthlyCapDisplay, asset);
  return monthlyPoolUnfunded(reward) ? `${cap} monthly · not funded` : `${formatRewardMinor(reward.committedMinor, asset)} funded · ${cap} monthly`;
}

function listedAssets(network: NetworkKey, assetAddress: string): readonly ListedAsset[] {
  const policy: Network = NETWORKS[network];
  const natives: readonly ListedAsset[] =
    policy.family === "solana"
      ? [{ kind: "native", address: SOLANA_NATIVE_ASSET, symbol: "SOL", decimals: 9 }]
      : [EVM_NATIVE_ASSET, EVM_ROUTER_NATIVE_ASSET].map((address) => ({ kind: "native", address, symbol: "ETH", decimals: 18 }));
  const reviewed = policy.assets.map((asset): ListedAsset => ({ kind: "stablecoin", address: asset.address, symbol: asset.symbol, decimals: asset.decimals }));
  const project: readonly ListedAsset[] = network === MAINNETS.robinhood ? [{ kind: "token", address: SLOP_TOKEN, symbol: "SLOP", decimals: 18 }] : [];
  const same = (address: string) => (policy.family === "evm" ? address.toLowerCase() === assetAddress.toLowerCase() : address === assetAddress);
  return [...natives, ...reviewed, ...project].filter((asset) => same(asset.address));
}

/** @throws {never} */
export function knownAsset({ network: rawNetwork, assetAddress, assetDecimals }: PaymentAsset): AssetTicker | undefined {
  const network = recordedName(rawNetwork);
  if (!isNetworkKey(network)) return undefined;
  const listed = listedAssets(network, recordedText(assetAddress)).find((asset) => asset.decimals === assetDecimals);
  return listed === undefined ? undefined : { kind: listed.kind, symbol: listed.symbol };
}

/** @throws {never} */
export function listedAsset(rawNetwork: NetworkKey, rawAssetAddress: string): PaymentAsset | undefined {
  const network = recordedName(rawNetwork);
  if (!isNetworkKey(network)) return undefined;
  const assetAddress = recordedText(rawAssetAddress);
  const [listed] = listedAssets(network, assetAddress);
  return listed === undefined ? undefined : { network, assetAddress, assetDecimals: listed.decimals };
}

/** @throws {never} */
export function knownAssetSymbol(payment: PaymentAsset): string | undefined {
  return knownAsset(payment)?.symbol;
}

function sameAssetAddress(rawNetwork: string, rawLeft: string, rawRight: string): boolean {
  const network = recordedName(rawNetwork);
  const left = recordedText(rawLeft);
  const right = recordedText(rawRight);
  return isNetworkKey(network) && NETWORKS[network].family === "evm" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** @throws {never} */
export function paymentAssetSymbol(asset: PaymentAsset, named?: NamedRewardAsset): string | undefined {
  const namedChain = named === undefined ? undefined : recordedName(named.network);
  const namedSymbol =
    named !== undefined && namedChain !== undefined && Object.hasOwn(MAINNETS, namedChain) && MAINNETS[namedChain as Chain] === recordedName(asset.network) && named.decimals === asset.assetDecimals && sameAssetAddress(asset.network, named.address, asset.assetAddress)
      ? assetSymbol(named)
      : undefined;
  return knownAssetSymbol(asset) ?? namedSymbol;
}

/** @throws {RangeError} */
export function formatAssetAmount(value: bigint, asset: PaymentAsset, named?: NamedRewardAsset): string {
  const recordedAddress = recordedText(asset.assetAddress);
  const label = paymentAssetSymbol(asset, named) ?? `token ${recordedAddress.slice(0, 6)}…${recordedAddress.slice(-4)}`;
  return `${formatBaseUnits({ value, decimals: asset.assetDecimals })} ${label}`;
}
