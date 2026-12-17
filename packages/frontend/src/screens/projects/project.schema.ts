// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"; spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"; spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import type { ProjectEvent } from "@repo/settlement/kernels/eventPool";
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { Result, Schema } from "effect";
import type { PoolCommitment } from "../../kernels/assetText.ts";
import type { CardProject, RewardAsset, SecurityBounty } from "../../kernels/rewardSummary.ts";

const Repository = Schema.Struct({ id: Schema.String, aliases: Schema.optional(Schema.Array(Schema.String)), githubUrl: Schema.optional(Schema.String) });

const Asset = Schema.Struct({
  kind: Schema.Literals(["native", "stablecoin", "token"]),
  network: Schema.Literals(["base", "ethereum", "robinhood", "solana"]),
  address: Schema.String,
  symbol: Schema.String,
  decimals: Schema.Number,
});

const Budget = Schema.Struct({ committedMinor: Schema.String, fundingState: Schema.Literals(["pledged", "committed"]), monthlyCapDisplay: Schema.String });

const Reward = Schema.Struct({
  kind: Schema.Literals(["monthly-pool", "external-prize-share"]),
  monthlyCapMinor: Schema.String,
  monthlyCapDisplay: Schema.String,
  chain: Schema.optional(Schema.NullOr(Schema.String)),
  cycleCaps: Schema.optional(Schema.Array(Schema.Struct({ cycleId: Schema.String, monthlyCapMinor: Schema.String }))),
  reviewBudget: Schema.optional(Budget),
  externalOpportunity: Schema.optional(Schema.Struct({ name: Schema.optional(Schema.String), advertisedAmountDisplay: Schema.optional(Schema.String), deadlineAt: Schema.optional(Schema.String), founderPledge: Schema.optional(Schema.Struct({ githubId: Schema.String })) })),
  rewardStartAt: Schema.optional(Schema.String),
  honorSystem: Schema.optional(Schema.Boolean),
});

const Bounty = Schema.Struct({
  rewardMode: Schema.Literals(["separate", "bounty-only"]),
  status: Schema.Literals(["draft", "pending-approval", "open", "paused", "closed"]),
  eligibility: Schema.Literals(["critical-loss-of-funds", "in-scope-security"]),
  amount: Schema.Struct({
    decimals: Schema.Number,
    grossMinor: Schema.String,
    asset: Schema.optional(Schema.Struct({ kind: Schema.Literals(["native", "stablecoin", "token"]), symbol: Schema.String })),
  }),
  funding: Schema.Struct({ state: Schema.String }),
  capacity: Schema.optional(Schema.Struct({ closesAt: Schema.NullOr(Schema.String) })),
});

const Participation = Schema.Union([
  Schema.Struct({ state: Schema.Literal("archived"), successorProjectId: Schema.String }),
  Schema.Struct({ state: Schema.Literal("permission-required") }),
]);

const FundingRoute = Schema.Struct({ address: Schema.String, asset: Schema.String, effectiveAt: Schema.String.check(Schema.makeFilter((value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, { expected: "the project funding routes name supported non-overlapping receiving addresses still still holds" })), network: Schema.String, replacedAt: Schema.NullOr(Schema.String.check(Schema.makeFilter((value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, { expected: "the project funding routes name supported non-overlapping receiving addresses still still holds" }))) });

const FundingRoutes = Schema.Struct({ addresses: Schema.Array(FundingRoute) }).check(Schema.makeFilter((funding) => {
  const assets: Record<string, string> = { base: "USDC", bitcoin: "BTC", ethereum: "USDC", solana: "USDC" };
  const base58Length = (value: string) => {
    const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    if (value.length < 32 || value.length > 44 || !/^[1-9A-HJ-NP-Za-km-z]+$/u.test(value)) return undefined;
    let number = 0n;
    for (const character of value) number = number * 58n + BigInt(alphabet.indexOf(character));
    let bytes = 0;
    for (; number > 0n; number >>= 8n) bytes += 1;
    let zeros = 0;
    while (value[zeros] === "1") zeros += 1;
    return zeros + bytes;
  };
  const bitcoinAddress = (value: string) => {
    if (value !== value.toLowerCase() || !value.startsWith("bc1") || value.lastIndexOf("1") !== 2 || value.length < 14 || value.length > 90) return false;
    const data = [...value.slice(3)].map((character) => "qpzry9x8gf2tvdw0s3jn54khce6mua7l".indexOf(character));
    if (data.some((entry) => entry < 0) || data.length < 7) return false;
    const generators = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
    let checksum = 1;
    for (const entry of [3, 3, 0, 2, 3, ...data]) {
      const top = checksum >>> 25;
      checksum = ((checksum & 0x1ffffff) << 5) ^ entry;
      generators.forEach((generator, index) => { if ((top >>> index) & 1) checksum ^= generator; });
    }
    const payload = data.slice(0, -6);
    const version = payload[0];
    if (version === undefined || version > 16) return false;
    let accumulator = 0;
    let bits = 0;
    const program: number[] = [];
    for (const entry of payload.slice(1)) {
      accumulator = (accumulator << 5) | entry;
      bits += 5;
      while (bits >= 8) { bits -= 8; program.push((accumulator >> bits) & 0xff); }
    }
    if (bits >= 5 || ((accumulator << (8 - bits)) & 0xff) !== 0 || program.length < 2 || program.length > 40) return false;
    if (version === 0) return (program.length === 20 || program.length === 32) && (checksum >>> 0) === 1;
    if (version === 1 && program.length !== 32) return false;
    return (checksum >>> 0) === 0x2bc830a3;
  };
  const receivingAddress = (network: string, value: string) => network === "solana"
    ? base58Length(value) === 32 && value !== "11111111111111111111111111111111"
    : network === "bitcoin"
      ? bitcoinAddress(value)
      : /^0x[0-9a-f]{40}$/u.test(value) && value !== "0x0000000000000000000000000000000000000000" && value !== "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  const routes = funding.addresses;
  if (routes.length > 32) return false;
  const seen = new Set();
  return routes.every((route, index) => { if (!Object.hasOwn(assets, route.network) || assets[route.network] !== route.asset || !receivingAddress(route.network, route.address)) return false; if (route.replacedAt !== null && route.replacedAt <= route.effectiveAt) return false; const key = `${route.network}:${route.asset}:${route.address}`; if (seen.has(key)) return false; seen.add(key); return routes.slice(0, index).filter((other) => other.network === route.network && other.asset === route.asset).every((other) => (other.replacedAt !== null && other.replacedAt <= route.effectiveAt) || (route.replacedAt !== null && route.replacedAt <= other.effectiveAt)); }); }, { expected: "the project funding routes name supported non-overlapping receiving addresses still still holds" }));

export const ProjectRecord = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  name: Schema.String,
  description: Schema.String,
  image: Schema.optional(Schema.String),
  status: Schema.Literals(["active", "paused"]),
  listingTier: Schema.optional(Schema.Literals(["featured", "community", "retired"])),
  participation: Schema.optional(Participation),
  steward: Schema.Struct({ displayName: Schema.String, github: Schema.Struct({ profileUrl: Schema.String }) }),
  links: Schema.Struct({ repository: Schema.String }),
  repositories: Schema.Array(Repository),
  reward: Reward,
  rewardAsset: Schema.optional(Asset),
  securityBounty: Schema.optional(Bounty),
  funding: Schema.optional(FundingRoutes),
  escrow: Schema.optional(Schema.Struct({ deployments: Schema.Array(Schema.Struct({ network: Schema.String, vault: Schema.String, kind: Schema.optional(Schema.String) })) })),
});

export type ProjectRecord = typeof ProjectRecord.Type;

export type Participation = typeof Participation.Type;

export interface CycleCap {
  readonly cycleId: string;
  readonly monthlyCapMinor: bigint;
}

export interface ShownProject extends CardProject {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly image?: string;
  readonly participation?: Participation;
  readonly steward: ProjectRecord["steward"];
  readonly repositoryUrl: string;
  readonly repositories: ProjectRecord["repositories"];
  readonly reward: CardProject["reward"] & {
    readonly monthlyCapDisplay: string;
    readonly chain?: string;
    readonly cycleCaps: ReadonlyArray<CycleCap>;
    readonly reviewBudget?: PoolCommitment;
    readonly honorSystem?: boolean;
  };
  readonly event?: ProjectEvent;
  readonly rewardAsset?: RewardAsset;
  readonly securityBounty?: SecurityBounty & { readonly funding: { readonly state: string } };
  readonly deployments: ReadonlyArray<{ readonly network: string; readonly vault: string }>;
  readonly record: unknown;
}

const decodeProject = Schema.decodeUnknownResult(ProjectRecord);

type Minor = string | undefined;

function minors(values: ReadonlyArray<Minor>): ReadonlyArray<bigint> | undefined {
  const parsed = values.map((value) => (value === undefined ? undefined : parseBaseUnits(value)));
  return parsed.every((value): value is bigint => value !== undefined) ? parsed : undefined;
}

function eventOf(reward: ProjectRecord["reward"]): ProjectEvent | undefined {
  const { deadlineAt, founderPledge } = reward.externalOpportunity ?? {};
  if (reward.kind !== "external-prize-share" || reward.rewardStartAt === undefined || deadlineAt === undefined || founderPledge === undefined) return undefined;
  return { start: Math.floor(Date.parse(reward.rewardStartAt) / 1000), deadline: Math.floor(Date.parse(deadlineAt) / 1000) };
}

/** @throws {never} */
export function projectOf(record: unknown): ShownProject | undefined {
  const decoded = decodeProject(record);
  if (!Result.isSuccess(decoded)) return undefined;
  const project = decoded.success;
  const { reward, securityBounty: bounty } = project;
  const caps = reward.cycleCaps ?? [];
  const amounts = minors([reward.monthlyCapMinor, reward.reviewBudget?.committedMinor ?? "0", bounty?.amount.grossMinor ?? "0", ...caps.map((cap) => cap.monthlyCapMinor)]);
  if (amounts === undefined) return undefined;
  const [monthlyCapMinor = 0n, committedMinor = 0n, grossMinor = 0n, ...capMinors] = amounts;
  return {
    id: project.id,
    slug: project.slug,
    name: project.name,
    description: project.description,
    image: project.image,
    status: project.status,
    listingTier: project.listingTier ?? "retired",
    participation: project.participation,
    steward: project.steward,
    repositoryUrl: project.links.repository,
    repositories: project.repositories,
    reward: {
      kind: reward.kind,
      monthlyCapMinor,
      monthlyCapDisplay: reward.monthlyCapDisplay,
      ...(reward.chain == null ? {} : { chain: reward.chain }),
      cycleCaps: caps.map((cap, index) => ({ cycleId: cap.cycleId, monthlyCapMinor: capMinors[index] ?? 0n })),
      reviewBudget: reward.reviewBudget && { committedMinor, fundingState: reward.reviewBudget.fundingState, monthlyCapDisplay: reward.reviewBudget.monthlyCapDisplay },
      externalOpportunity: reward.externalOpportunity,
      honorSystem: reward.honorSystem,
    },
    event: eventOf(reward),
    rewardAsset: project.rewardAsset,
    securityBounty: bounty && { ...bounty, amount: { ...bounty.amount, grossMinor }, closesAt: bounty.capacity?.closesAt ?? null },
    deployments: (project.escrow?.deployments ?? []).flatMap(({ network, vault, kind }) => (kind === "prize" ? [] : [{ network, vault }])),
    record,
  };
}
