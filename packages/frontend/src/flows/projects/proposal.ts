// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"; spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting"; spec/settlement/money.md, "Each fee rate is named once"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { type Chain, EVM_NATIVE_ASSET, NETWORKS, SOLANA_NATIVE_ASSET } from "@repo/settlement/kernels/networks";
import { payoutFeeBasisPoints, unvaultedPoolFeeBasisPoints, withdrawalFeeBasisPoints } from "../../../gen/settlement__money.ts";
import { MAINNETS } from "../../kernels/assetText.ts";
import { nonPublicIpv4 } from "../../kernels/projectLinks.ts";

export const maxProjectIdLength = 43;
export const maxProjectImageLength = 16_384;
export const maxProposalFieldLength = 4_000;

const maxMonthlyCapMinor = 1_000_000_000_000_000n;
const maxBaseUnits = (1n << 128n) - 1n;
const stablecoinDecimals = 6;
const unknownTokenDecimals = 36;
const assetAmount = /^(0|[1-9]\d{0,12})(?:\.(\d{1,36}))?$/u;
const zeroAmount = /^0(?:\.0+)?$/u;
const repositoryPath = /^(?!\.{1,2}\/)[A-Za-z0-9_.-]+\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/u;
const repositoryLink = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s?#]+)\/([^/\s?#]+?)(?:\.git)?(?:\/[^\s]*)?(?:[?#][^\s]*)?$/iu;
const repositorySsh = /^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/iu;
const repositoryBare = /^([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+)\/$/u;

export const emptyProposal = Object.freeze({
  name: "",
  repository: "",
  repositoryNumericId: "",
  repositoryNodeId: "",
  integrationBranch: "main",
  sourceCommit: "",
  stewardKind: "organization",
  stewardLogin: "",
  stewardActorId: "",
  stewardNodeId: "",
  headline: "",
  image: "",
  goal: "",
  website: "",
  x: "",
  criteria: "",
  contributionGuide: "",
  supportedTasks: "",
  requiredTests: "",
  reviewExpectations: "",
  securityContact: "",
  closurePolicy: "",
  automaticClosure: "false",
  closureScope: "slop_only",
  submissionFee: "true",
  wantedIssues: "true",
  reportDeposit: "true",
  maintainerNotes: "",
  fundingMode: "none",
  monthlyPool: "",
  settlementChain: "base",
  rewardKind: "stablecoin",
  rewardAssetAddress: "",
  rewardAssetSymbol: "",
  prizeName: "",
  prizeOrganizer: "",
  prizeAmountDisplay: "",
  prizeRulesUrl: "",
  prizeRulesSha256: "",
  prizeStartAt: "",
  prizeDeadlineAt: "",
  prizeFounderPledge: "",
  copyrightModel: "unknown",
  legalHolder: "",
  licenseSpdx: "",
  licenseCommit: "",
  licenseDigest: "",
  inboundMode: "unknown",
  inboundTermsUrl: "",
  inboundCommit: "",
  inboundDigest: "",
  inboundVersion: "",
  inboundAcceptance: "",
  assignmentAssignee: "",
  assignmentUrl: "",
  assignmentDigest: "",
  assignmentVersion: "",
  assignmentSignedAt: "",
});

export type Proposal = { -readonly [Field in keyof typeof emptyProposal]: string };

export type ProposalField = keyof Proposal;

export interface PoolToken {
  readonly symbol: string;
  readonly decimals?: number;
}

export interface MonthlyPoolValue {
  readonly display: string;
  readonly minor: string;
  readonly valid: boolean;
  readonly error?: string;
}

/** @throws {never} */
export function validRepositoryPath(value: string): boolean {
  return value.length <= 201 && repositoryPath.test(value);
}

/** @throws {never} */
export function normalizeRepositoryInput(value: string): string {
  const trimmed = value.trim();
  const match = repositoryLink.exec(trimmed) ?? repositorySsh.exec(trimmed) ?? repositoryBare.exec(trimmed);
  return match ? normalizeRepositoryInput(`${match[1]}/${match[2]}`) : trimmed;
}

/** @throws {never} */
export function boundedText(value: string, minimum: number, maximum: number): boolean {
  const length = value.trim().length;
  return length >= minimum && length <= maximum;
}

/** @throws {never} */
export function contributionLength(value: string): number {
  return [...value.trim()].length;
}

/** @throws {never} */
export function boundedContribution(value: string, minimum: number, maximum: number): boolean {
  const length = contributionLength(value);
  return length >= minimum && length <= maximum;
}

/** @throws {never} */
export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "")
    .slice(0, maxProjectIdLength)
    .replace(/-$/u, "");
  return slug === "new" ? "new-project" : slug;
}

function parsedUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function safeProposalHttpsUrl(value: string): boolean {
  if (value.length === 0 || value.length > 500 || /\s/u.test(value) || value.includes("#") || !/^https:\/\/[^/\\\s]/iu.test(value)) return false;
  const parsed = parsedUrl(value);
  if (parsed === undefined || parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port === "0") return false;
  const hostname = parsed.hostname.replace(/\.$/u, "");
  const labels = hostname.split(".");
  const topLabel = labels[labels.length - 1] ?? "";
  return hostname.length <= 253 && labels.length > 1 && topLabel !== "localhost" && topLabel !== "local" && topLabel !== "internal" && topLabel !== "corp" && topLabel !== "lan" && hostname !== "home.arpa" && !hostname.endsWith(".home.arpa") && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label)) && !nonPublicIpv4(hostname);
}

/** @throws {never} */
export function immutableProposalTermsUrl(value: string, repository: string, commit: string): boolean {
  const parsed = safeProposalHttpsUrl(value) ? parsedUrl(value) : undefined;
  if (parsed === undefined) return false;
  const prefix = `/${repository}/blob/${commit}/`;
  return parsed.origin === "https://github.com" && !parsed.search && parsed.pathname.startsWith(prefix) && parsed.pathname.length > prefix.length;
}

type ParsedAmount = { readonly minor: bigint } | { readonly error: string };

function parseAssetAmount(value: string, decimals: number): ParsedAmount {
  const match = assetAmount.exec(value);
  if (!match) return { error: "amount must be a plain decimal number" };
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > unknownTokenDecimals) return { error: "token decimals are invalid" };
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) return { error: `amount has more decimal places than the asset's ${decimals}` };
  return { minor: BigInt(match[1] ?? "0") * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0") };
}

function grouped(whole: bigint): string {
  return whole.toString().replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
}

/** @throws {never} */
export function monthlyCapDisplay(minor: bigint): string | undefined {
  if (minor < 0n || minor > maxMonthlyCapMinor || minor % 10_000n !== 0n) return undefined;
  const cents = Number((minor % 1_000_000n) / 10_000n);
  return `$${grouped(minor / 1_000_000n)}${cents === 0 ? "" : `.${String(cents).padStart(2, "0")}`}`;
}

function invalid(value: string, token: PoolToken | undefined, error: string): MonthlyPoolValue {
  const message = value.trim() === "" || zeroAmount.test(value)
    ? "Enter a positive amount."
    : token ? error : "Use up to 2 decimals, at most 1 billion.";
  return { display: token ? `0 ${token.symbol}` : "$0", minor: "0", valid: false, error: message };
}

/** @throws {never} */
export function monthlyPoolValue(value: string, token?: PoolToken): MonthlyPoolValue {
  const amount = value.trim();
  const parsed = parseAssetAmount(amount, token?.decimals ?? (token ? unknownTokenDecimals : stablecoinDecimals));
  if ("error" in parsed) return invalid(amount, token, parsed.error);
  if (parsed.minor === 0n) return invalid(amount, token, "Enter a positive amount.");
  if (token === undefined) {
    const display = monthlyCapDisplay(parsed.minor);
    return display === undefined ? invalid(amount, token, "") : { display, minor: parsed.minor.toString(), valid: true };
  }
  if (token.decimals === undefined) return { display: `${formatBaseUnits({ value: parsed.minor, decimals: unknownTokenDecimals })} ${token.symbol}`, minor: "0", valid: true };
  if (parsed.minor > maxBaseUnits) return invalid(amount, token, "monthly amount is too large");
  return { display: `${formatBaseUnits({ value: parsed.minor, decimals: token.decimals })} ${token.symbol}`, minor: parsed.minor.toString(), valid: true };
}

export type RewardAssetKind = "stablecoin" | "token" | "native";

export interface FundingChoice {
  readonly mode: "none" | "monthly";
  readonly network: Chain;
  readonly assetKind: RewardAssetKind;
  readonly tokenAddress: string;
  readonly tokenSymbol: string;
  readonly monthlyAmount: string;
}

export interface RewardAssetChoice {
  readonly network: Chain;
  readonly kind: RewardAssetKind;
  readonly address: string;
  readonly symbol: string;
}

export interface MonthlyPoolReward {
  readonly kind: "monthly-pool";
  readonly currency: string;
  readonly chain: Chain;
  readonly rewardStartAt: string;
  readonly cycle: "calendar-month-utc";
  readonly monthlyCapMinor: string;
  readonly monthlyCapDisplay: string;
  readonly committedMinor: "0";
  readonly paymentMode: "disabled";
  readonly feeBasisPoints: number;
  readonly unusedFunds: "rollover-without-cap-increase";
  readonly fundingState: "pledged";
}

export interface EscrowPolicy {
  readonly schemaVersion: "1";
  readonly effectiveCycle: string;
  readonly chain: Chain;
  readonly feeBasisPoints: number;
  readonly withdrawalFeeBasisPoints: number;
  readonly feeMode: "deduct-from-gross";
  readonly deployments: readonly [];
}

export type RewardFields =
  | { readonly reward: MonthlyPoolReward }
  | { readonly escrow: EscrowPolicy; readonly rewardAsset: RewardAssetChoice; readonly reward: MonthlyPoolReward };

function monthlyPool(chain: Chain, currency: string, rewardStartAt: string, amount: { readonly minor: string; readonly display: string }, feeBasisPoints: number): MonthlyPoolReward {
  return {
    kind: "monthly-pool",
    currency,
    chain,
    rewardStartAt,
    cycle: "calendar-month-utc",
    monthlyCapMinor: amount.minor,
    monthlyCapDisplay: amount.display,
    committedMinor: "0",
    paymentMode: "disabled",
    feeBasisPoints,
    unusedFunds: "rollover-without-cap-increase",
    fundingState: "pledged",
  };
}

function fundedAsset(choice: FundingChoice): { readonly asset: RewardAssetChoice; readonly amount: { readonly minor: string; readonly display: string } } {
  const network = NETWORKS[MAINNETS[choice.network]];
  if (choice.assetKind === "token") {
    const symbol = choice.tokenSymbol.trim();
    return { asset: { network: choice.network, kind: "token", address: choice.tokenAddress.trim(), symbol }, amount: { minor: "0", display: `0 ${symbol}` } };
  }
  if (choice.assetKind === "native") {
    const native = network.family === "solana" ? { address: SOLANA_NATIVE_ASSET, symbol: "SOL", decimals: 9 } : { address: EVM_NATIVE_ASSET, symbol: "ETH", decimals: 18 };
    return { asset: { network: choice.network, kind: "native", address: native.address, symbol: native.symbol }, amount: monthlyPoolValue(choice.monthlyAmount, native) };
  }
  const stablecoin = network.assets[0];
  return { asset: { network: choice.network, kind: "stablecoin", address: stablecoin.address, symbol: stablecoin.symbol }, amount: monthlyPoolValue(choice.monthlyAmount) };
}

/** @throws {never} */
export function rewardFields(choice: FundingChoice, now: string): RewardFields {
  if (choice.mode === "none") return { reward: monthlyPool("base", "USDC", now, { minor: "0", display: "$0" }, unvaultedPoolFeeBasisPoints) };
  const { asset, amount } = fundedAsset(choice);
  return {
    escrow: {
      schemaVersion: "1",
      effectiveCycle: now.slice(0, 7),
      chain: choice.network,
      feeBasisPoints: payoutFeeBasisPoints,
      withdrawalFeeBasisPoints,
      feeMode: "deduct-from-gross",
      deployments: [],
    },
    rewardAsset: asset,
    reward: monthlyPool(choice.network, asset.symbol, now, amount, payoutFeeBasisPoints),
  };
}

const projectImage =/^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/u;

function decodedImage(value: string): string | undefined {
  try {
    return atob(value.slice(value.indexOf(",") + 1));
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function projectImageProblem(value: string): string | undefined {
  if (value.length > maxProjectImageLength || !projectImage.test(value)) return "Project image must be a small WebP or JPEG image.";
  const bytes = decodedImage(value);
  if (bytes === undefined) return "Project image encoding is invalid.";
  const matches = value.startsWith("data:image/webp;")
    ? bytes.slice(0, 4) === "RIFF" && bytes.slice(8, 12) === "WEBP"
    : bytes.startsWith("\xff\xd8\xff") && bytes.endsWith("\xff\xd9");
  return matches ? undefined : "Project image bytes must match its WebP or JPEG type.";
}

/** @throws {never} */
export function proposalOf(stored: unknown): Proposal | null {
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return null;
  const record = stored as Readonly<Record<string, unknown>>;
  const draft: Proposal = { ...emptyProposal };
  for (const field of Object.keys(emptyProposal) as ProposalField[]) {
    const entry = record[field];
    if (typeof entry === "string" && entry.length <= (field === "image" ? maxProjectImageLength : maxProposalFieldLength)) draft[field] = entry;
  }
  return draft;
}
