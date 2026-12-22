// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"; spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"; spec/frontend/projections.md, "An external prize's standing freezes at its deadline and gives its founder nothing"
import type { RegisteredRepository, RepositoryRegistry } from "@repo/points/client";
import { parseBaseUnits } from "@repo/settlement/kernels/amounts";
import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { Result, Schema } from "effect";
import type { ProjectTerms } from "../projections/projectView.ts";
import { historicalProjects, listedProjects, type RegistryBoot, type RegistryProject } from "./registry.vibe";

const Repository = Schema.Struct({
  id: Schema.String,
  aliases: Schema.optional(Schema.Array(Schema.String)),
  displayName: Schema.String,
  githubUrl: Schema.String,
  description: Schema.String,
  integrationBranch: Schema.String,
  nodeId: Schema.optional(Schema.String),
  countsFrom: Schema.optional(Schema.String),
});

const Manifest = Schema.Struct({
  id: Schema.String,
  status: Schema.Literals(["active", "paused"]),
  authority: Schema.Struct({ repositoryNodeId: Schema.String }),
  repositories: Schema.Array(Repository),
  skill: Schema.Struct({ sourcePath: Schema.String }),
});

const Exclusion = Schema.Struct({
  actorId: Schema.String,
  relationship: Schema.Literals(["owner", "funded-employee", "related-party"]),
  fromCycle: Schema.String,
  untilCycle: Schema.NullOr(Schema.String),
});

const Terms = Schema.Struct({
  id: Schema.String,
  repositories: Schema.Array(Schema.Struct({ id: Schema.String, countsFrom: Schema.optional(Schema.String) })),
  escrow: Schema.optional(Schema.Struct({ effectiveCycle: Schema.String, chain: Schema.String })),
  reward: Schema.Struct({
    kind: Schema.Literals(["monthly-pool", "external-prize-share"]),
    currency: Schema.NullOr(Schema.String),
    chain: Schema.NullOr(Schema.String),
    rewardStartAt: Schema.String,
    monthlyCapMinor: Schema.String,
    feeBasisPoints: Schema.Number,
    fundingState: Schema.Literals(["committed", "external-opportunity", "pledged"]),
    cycleCaps: Schema.optional(Schema.Array(Schema.Struct({ cycleId: Schema.String, monthlyCapMinor: Schema.String }))),
    payoutExclusions: Schema.optional(Schema.Array(Exclusion)),
    externalOpportunity: Schema.optional(Schema.Struct({
      name: Schema.String,
      advertisedAmountDisplay: Schema.String,
      deadlineAt: Schema.optional(Schema.String),
      founderPledge: Schema.optional(Schema.Struct({ githubId: Schema.String, basisPoints: Schema.Number })),
    })),
    maintainerShare: Schema.optional(Schema.Number),
    maintainerShareHistory: Schema.optional(Schema.Array(Schema.Struct({ throughCycle: Schema.String, basisPoints: Schema.Number }))),
  }),
});

const decodeManifest = Schema.decodeUnknownResult(Manifest);
const decodeTerms = Schema.decodeUnknownResult(Terms);

const recordedText = (value: string) => value.trim();
const recordedKeys = new Set(["status", "kind", "fundingState", "relationship"]);

function recordedValue(value: unknown, key = ""): unknown {
  if (typeof value === "string") return recordedKeys.has(key) ? value.trim().toLowerCase() : value.trim();
  if (Array.isArray(value)) return value.map((entry) => recordedValue(entry));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([entryKey, entry]) => [recordedText(entryKey), recordedValue(entry, recordedText(entryKey))]));
  return value;
}

type Manifest = typeof Manifest.Type;

function pathOf(githubUrl: string): readonly [string, string] | undefined {
  const url = URL.parse(recordedText(githubUrl));
  const [owner, name] = url === null ? [] : url.pathname.split("/").map((part) => recordedText(decodeURIComponent(part))).filter((part) => part !== "");
  return owner === undefined || name === undefined ? undefined : [owner, name];
}

function repositoriesOf(manifest: Manifest): ReadonlyArray<RegisteredRepository> | undefined {
  const rows = manifest.repositories.map((repository, index) => {
    const path = pathOf(repository.githubUrl);
    if (path === undefined) return undefined;
    const [owner, name] = path;
    const recordedNodeId = repository.nodeId === undefined ? "" : recordedText(repository.nodeId);
    const nodeId = index === 0 ? recordedText(manifest.authority.repositoryNodeId) : recordedNodeId === "" ? recordedText(repository.id) : recordedNodeId;
    const aliases = (repository.aliases ?? []).map(recordedText).filter((alias, aliasIndex, all) => alias !== "" && all.indexOf(alias) === aliasIndex);
    return {
      id: recordedText(repository.id),
      owner,
      name,
      displayName: recordedText(repository.displayName),
      githubUrl: recordedText(repository.githubUrl),
      description: recordedText(repository.description),
      integrationBranch: recordedText(repository.integrationBranch),
      projectId: recordedText(manifest.id),
      nodeId,
      aliases,
    } satisfies RegisteredRepository;
  });
  return rows.every((row): row is RegisteredRepository => row !== undefined) ? rows : undefined;
}

function manifestsOf(projects: ReadonlyArray<RegistryProject>): ReadonlyArray<{ readonly manifest: Manifest; readonly repositories: ReadonlyArray<RegisteredRepository> }> {
  return projects.flatMap((project) => {
    const decoded = decodeManifest(recordedValue(project));
    if (!Result.isSuccess(decoded)) return [];
    const repositories = repositoriesOf(decoded.success);
    return repositories === undefined ? [] : [{ manifest: decoded.success, repositories }];
  });
}

/** @throws {never} */
export function repositoryRegistryOf(boot: RegistryBoot): RepositoryRegistry {
  const historical = manifestsOf(historicalProjects(boot));
  const targets = manifestsOf(listedProjects(boot)).filter(({ manifest }) => recordedText(manifest.status).toLowerCase() === "active");
  return {
    registered: historical.flatMap(({ repositories }) => repositories),
    targets: targets.flatMap(({ repositories }) => repositories),
    projects: historical.map(({ manifest }) => ({ id: recordedText(manifest.id), skillSourcePath: recordedText(manifest.skill.sourcePath) })),
  };
}

function termsOf(project: RegistryProject): ProjectTerms | undefined {
  const decoded = decodeTerms(recordedValue(project));
  if (!Result.isSuccess(decoded)) return undefined;
  const { id, repositories, escrow, reward } = decoded.success;
  const caps = reward.cycleCaps ?? [];
  const minors = [reward.monthlyCapMinor, ...caps.map((cap) => cap.monthlyCapMinor)].map((minor) => parseBaseUnits(minor));
  const [monthlyCapMinor, ...capMinors] = minors;
  if (monthlyCapMinor === undefined || capMinors.some((minor) => minor === undefined)) return undefined;
  const common = {
    id: recordedText(id),
    rewardStartAt: recordedText(reward.rewardStartAt),
    repositories: repositories.map((repository) => ({ id: recordedText(repository.id), ...(repository.countsFrom === undefined || recordedText(repository.countsFrom) === "" ? {} : { countsFrom: recordedText(repository.countsFrom) }) })),
    payoutExclusions: (reward.payoutExclusions ?? []).map((entry) => ({ actorId: recordedText(entry.actorId), relationship: entry.relationship, fromCycle: recordedText(entry.fromCycle), untilCycle: entry.untilCycle === null || recordedText(entry.untilCycle) === "" ? null : recordedText(entry.untilCycle) })),
  };
  if (reward.kind === "external-prize-share") {
    const opportunity = reward.externalOpportunity;
    const event = opportunity?.deadlineAt === undefined || recordedText(opportunity.deadlineAt) === "" || opportunity.founderPledge === undefined ? undefined : { deadlineAt: recordedText(opportunity.deadlineAt), founderGithubId: recordedText(opportunity.founderPledge.githubId), pledgeBasisPoints: opportunity.founderPledge.basisPoints };
    return { ...common, reward: { kind: "external-prize-share", feeBasisPoints: reward.feeBasisPoints, opportunityName: opportunity === undefined ? undefined : recordedText(opportunity.name), advertisedAmountDisplay: opportunity === undefined ? undefined : recordedText(opportunity.advertisedAmountDisplay), ...(event === undefined ? {} : { event }) } };
  }
  if (reward.fundingState === "external-opportunity" || reward.currency === null || reward.chain === null) return undefined;
  return {
    ...common,
    reward: {
      kind: "monthly-pool",
      currency: recordedText(reward.currency),
      chain: recordedText(reward.chain),
      feeBasisPoints: reward.feeBasisPoints,
      monthlyCapMinor,
      cycleCaps: caps.map((cap, index) => ({ cycleId: recordedText(cap.cycleId), monthlyCapMinor: capMinors[index] ?? 0n })),
      fundingState: reward.fundingState,
      escrow: escrow === undefined ? undefined : { effectiveCycle: recordedText(escrow.effectiveCycle), chain: recordedText(escrow.chain) },
      maintainerShare: {
        setting: reward.maintainerShare ?? 0,
        history: (reward.maintainerShareHistory ?? []).flatMap((entry) => {
          const throughMonth = parsePeriod(recordedText(entry.throughCycle));
          return throughMonth === undefined ? [] : [{ throughMonth, basisPoints: entry.basisPoints }];
        }),
      },
    },
  };
}

/** @throws {never} */
export function projectTermsOf(boot: RegistryBoot): ReadonlyArray<ProjectTerms> {
  return historicalProjects(boot).flatMap((project) => {
    const terms = termsOf(project);
    return terms === undefined ? [] : [terms];
  });
}
