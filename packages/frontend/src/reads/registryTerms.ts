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

type Manifest = typeof Manifest.Type;

function pathOf(githubUrl: string): readonly [string, string] | undefined {
  const url = URL.parse(githubUrl);
  if (
    url === null ||
    url.protocol !== "https:" ||
    url.hostname.toLowerCase() !== "github.com" ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) return undefined;
  const [owner, name, ...rest] = url.pathname.split("/").filter((part) => part !== "");
  if (owner === undefined || name === undefined || rest.length > 0) return undefined;
  return /^[A-Za-z0-9-]+$/u.test(owner) && /^[A-Za-z0-9._-]+$/u.test(name) && name !== "." && name !== ".." ? [owner, name] : undefined;
}

function repositoriesOf(manifest: Manifest): ReadonlyArray<RegisteredRepository> | undefined {
  const rows = manifest.repositories.map((repository, index) => {
    const path = pathOf(repository.githubUrl);
    if (path === undefined) return undefined;
    const [owner, name] = path;
    const nodeId = index === 0 ? manifest.authority.repositoryNodeId : (repository.nodeId ?? repository.id);
    return {
      id: repository.id,
      owner,
      name,
      displayName: repository.displayName,
      githubUrl: repository.githubUrl,
      description: repository.description,
      integrationBranch: repository.integrationBranch,
      projectId: manifest.id,
      nodeId,
      aliases: repository.aliases ?? [],
    } satisfies RegisteredRepository;
  });
  return rows.every((row): row is RegisteredRepository => row !== undefined) ? rows : undefined;
}

function manifestsOf(projects: ReadonlyArray<RegistryProject>): ReadonlyArray<{ readonly manifest: Manifest; readonly repositories: ReadonlyArray<RegisteredRepository> }> {
  return projects.flatMap((project) => {
    const decoded = decodeManifest(project);
    if (!Result.isSuccess(decoded)) return [];
    const repositories = repositoriesOf(decoded.success);
    return repositories === undefined ? [] : [{ manifest: decoded.success, repositories }];
  });
}

/** @throws {never} */
export function repositoryRegistryOf(boot: RegistryBoot): RepositoryRegistry {
  const historical = manifestsOf(historicalProjects(boot));
  const targets = manifestsOf(listedProjects(boot)).filter(({ manifest }) => manifest.status === "active");
  return {
    registered: historical.flatMap(({ repositories }) => repositories),
    targets: targets.flatMap(({ repositories }) => repositories),
    projects: historical.map(({ manifest }) => ({ id: manifest.id, skillSourcePath: manifest.skill.sourcePath })),
  };
}

function termsOf(project: RegistryProject): ProjectTerms | undefined {
  const decoded = decodeTerms(project);
  if (!Result.isSuccess(decoded)) return undefined;
  const { id, repositories, escrow, reward } = decoded.success;
  const caps = reward.cycleCaps ?? [];
  const minors = [reward.monthlyCapMinor, ...caps.map((cap) => cap.monthlyCapMinor)].map((minor) => parseBaseUnits(minor));
  const [monthlyCapMinor, ...capMinors] = minors;
  if (monthlyCapMinor === undefined || capMinors.some((minor) => minor === undefined)) return undefined;
  const common = { id, rewardStartAt: reward.rewardStartAt, repositories, payoutExclusions: reward.payoutExclusions ?? [] };
  if (reward.kind === "external-prize-share") {
    const opportunity = reward.externalOpportunity;
    const event = opportunity?.deadlineAt === undefined || opportunity.founderPledge === undefined ? undefined : { deadlineAt: opportunity.deadlineAt, founderGithubId: opportunity.founderPledge.githubId, pledgeBasisPoints: opportunity.founderPledge.basisPoints };
    return { ...common, reward: { kind: "external-prize-share", feeBasisPoints: reward.feeBasisPoints, opportunityName: opportunity?.name, advertisedAmountDisplay: opportunity?.advertisedAmountDisplay, ...(event === undefined ? {} : { event }) } };
  }
  if (reward.fundingState === "external-opportunity" || reward.currency === null || reward.chain === null) return undefined;
  return {
    ...common,
    reward: {
      kind: "monthly-pool",
      currency: reward.currency,
      chain: reward.chain,
      feeBasisPoints: reward.feeBasisPoints,
      monthlyCapMinor,
      cycleCaps: caps.map((cap, index) => ({ cycleId: cap.cycleId, monthlyCapMinor: capMinors[index] ?? 0n })),
      fundingState: reward.fundingState,
      escrow,
      maintainerShare: {
        setting: reward.maintainerShare ?? 0,
        history: (reward.maintainerShareHistory ?? []).flatMap((entry) => {
          const throughMonth = parsePeriod(entry.throughCycle);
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
