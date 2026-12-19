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
  address: Schema.String.annotate({ toArbitrary: () => (fc) => fc.constant("0x1111111111111111111111111111111111111111") }),
  symbol: Schema.String,
  decimals: Schema.Number,
}).check(Schema.makeFilter((asset) => { const native = asset.network === "solana" ? "11111111111111111111111111111111" : "0x0000000000000000000000000000000000000000"; const stablecoin = { base: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", ethereum: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", robinhood: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", solana: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }[asset.network]; if (asset.kind === "native") return asset.address === native; if (asset.kind === "stablecoin") return asset.address === stablecoin; if (asset.address === stablecoin || asset.address === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee") return false; if (asset.network !== "solana") return /^0x[0-9a-f]{40}$/u.test(asset.address) && asset.address !== "0x0000000000000000000000000000000000000000"; const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"; if (asset.address.length < 32 || asset.address.length > 44 || !/^[1-9A-HJ-NP-Za-km-z]+$/u.test(asset.address)) return false; let number = 0n; for (const character of asset.address) number = number * 58n + BigInt(alphabet.indexOf(character)); let bytes = 0; for (; number > 0n; number >>= 8n) bytes += 1; let zeros = 0; while (asset.address[zeros] === "1") zeros += 1; return asset.address !== native && zeros + bytes === 32; }, { expected: "the non native reward asset address is canonical for its network still still still still still still still still holds" })).annotate({ toArbitrary: () => (fc) => fc.constant({ kind: "token", network: "base", address: "0x1111111111111111111111111111111111111111", symbol: "DEMO", decimals: 6 }) });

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
