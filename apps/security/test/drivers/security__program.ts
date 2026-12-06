// spec/security/program.md, "A program revision needs current owner authority and exact split rules"; spec/security/program.md, "Administrators approve a split exception for one exact future revision"; spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { d1 } from "@repo/platform/d1";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { type ProgramChange, ProgramRefused, SecurityProgramFunds, SecurityProgramPublication } from "@repo/ports/security";
import type { Driver, Options } from "../../gen/security__program.conformance.ts";
import type { Event, Offer, Program, ProgramStatus } from "../../gen/security__program.ts";
import { type ProgramFundsView, fundsCompatible, platformProject } from "../../src/program/manifest.ts";
import { SecurityProgramPublicationLive } from "../../src/program/publication.vibe";
import { configuredProgram, programOf } from "../../src/program/store.vibe";

type Outcome = "accepted" | "refused";

interface View {
  readonly project: string;
  readonly projectRevision: number;
  readonly offer: Offer;
  readonly revision: number;
  readonly publishedAt: number;
  readonly revisions: ReadonlyArray<number>;
  readonly administrators: ReadonlyArray<number>;
  readonly feeOnTop: boolean;
}

const administrator = 18633264;
const fundingObserver = -1;
const earlierRecord = -2;
const snapshotMaxAgeMs = 1_800_000;
const epoch = Date.UTC(2031, 0, 1);
const repository = "slop-test/program";
const usdcBase = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const eurcBase = "0x60a3e35cc302bfa44cb288bc5a4f316fdb1adb42";
const bountyOnly = { kind: "monthly-pool", monthlyCapMinor: "0", committedMinor: "0", paymentMode: "disabled" } as const;
const statusNames: Readonly<Record<ProgramStatus, string>> = {
  Unpublished: "draft",
  PendingApproval: "pending-approval",
  Open: "open",
  Paused: "paused",
  Closed: "closed",
};
const eurcAsset = {
  kind: "token",
  network: "base",
  chainId: "8453",
  cluster: null,
  address: eurcBase,
  symbol: "EURC",
  decimals: 6,
  verifiedAt: new Date(epoch).toISOString(),
} as const;
const eurcModelAsset = JSON.stringify(eurcAsset);

const clock = settableClock(epoch);

interface World {
  project: string;
  projectRevision: number;
  sqlRevision: number;
  publishSeq: number;
  fundingObservedAt: number;
  funds: ProgramFundsView | undefined;
  previousTerms: unknown;
  approvedRevisions: Set<number>;
}

const fresh = (): World => ({
  project: "",
  projectRevision: 1,
  sqlRevision: 0,
  publishSeq: 0,
  fundingObservedAt: 0,
  funds: undefined,
  previousTerms: undefined,
  approvedRevisions: new Set(),
});

let world = fresh();

const fundsLayer = Layer.succeed(SecurityProgramFunds, {
  read: ({ terms }) => Effect.sync(() => {
    const current = world.funds;
    if (current === undefined || !fundsCompatible(terms.amount, current)) return { funds: undefined, guards: [] };
    return { funds: current, guards: [] };
  }),
});

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const runtime = ManagedRuntime.make(Layer.provideMerge(
  SecurityProgramPublicationLive,
  Layer.mergeAll(
    d1(db),
    clock.layer,
    Layer.orDie(rolesFrom({ ADMIN_GITHUB_IDS: String(administrator), PROJECT_MODERATOR_GITHUB_IDS: String(administrator) })),
    fundsLayer,
  ),
));

const iso = (ms: number) => new Date(epoch + ms).toISOString();
const validLimbs = (amount: ReadonlyArray<number>) => amount.length > 0 && amount.every((limb) => Number.isSafeInteger(limb) && limb >= 0 && limb <= 999);
const minorOf = (amount: ReadonlyArray<number>) => amount.reduceRight((total, limb) => total * 1000n + BigInt(limb), 0n);

function modelAssetOf(stored: string): string {
  if (stored === "USDC") return "usdc";
  if (stored === eurcModelAsset) return "eurc";
  return stored;
}

function amountOf(offer: Offer) {
  const grossMinor = validLimbs(offer.gross) ? minorOf(offer.gross).toString() : "0";
  if (offer.asset === "usdc") return { currency: "USDC", decimals: 6, network: "base", grossMinor };
  if (offer.asset === "eurc") return { currency: "EURC", decimals: 6, network: "base", grossMinor, asset: eurcAsset };
  return { currency: offer.asset, decimals: 6, network: "base", grossMinor };
}

function termsOf(offer: Offer, by: number, seq: number) {
  const person = { githubId: String(by), githubLogin: by === administrator ? "administrator" : `member-${by}` };
  const exclusions = offer.excludedFindings.map((length, index) => length <= 0 ? "" : String(index).padEnd(length, "x").slice(0, length));
  return {
    version: "1",
    status: statusNames[offer.status],
    rewardMode: "bounty-only",
    eligibility: offer.eligibility === "InScopeSecurity" ? "in-scope-security" : "critical-loss-of-funds",
    ...(offer.policy === "AfterApproval" ? { fundingPolicy: "after-approval" } : {}),
    amount: amountOf(offer),
    split: offer.split === "FullAward" ? { researcherBasisPoints: 10000, slopBasisPoints: 0 } : offer.split === "FeeOnTop" ? { researcherBasisPoints: 10000, slopBasisPoints: 1500 } : { researcherBasisPoints: 7500, slopBasisPoints: 2500 },
    sponsor: { name: "Slop", githubId: null },
    funding: { state: "pledged" },
    capacity: { awards: offer.policy === "AfterApproval" ? null : 3, closesAt: null, exhaustionRule: "Each qualifying finding is decided on its own." },
    scope: {
      sourceRevisions: [{ repository, commit: "0".repeat(40) }],
      deployments: [],
      includedAssets: [repository],
      excludedDependencies: [],
      ...(offer.excludedFindings.length > 0 ? { excludedFindings: exclusions } : {}),
      testingPermission: "Use local tests with synthetic funds only.",
      severityRubric: "Critical findings lose funds.",
      lossDefinition: "Any loss of user funds.",
    },
    intake: { kind: "github-private-vulnerability-reporting", repository },
    responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
    approvers: { technical: [person], financial: [person], dispute: [person] },
    dispute: { authority: "advisory", process: "Request a review through the private case appeal." },
    disclosure: `Keep reports private until disclosure approval (attempt ${seq}).`,
    safeHarbor: "Report in good faith and follow the published testing rules.",
  };
}

function manifestOf(projectId: string, securityBounty: unknown) {
  return {
    id: projectId,
    status: "active",
    repositories: [{ id: repository }],
    reward: bountyOnly,
    ...(securityBounty === undefined ? {} : { securityBounty }),
  };
}

async function storeRevision(projectId: string, securityBounty: unknown, actorId: string | null, at: string) {
  const revision = ++world.sqlRevision;
  const manifest = JSON.stringify(manifestOf(projectId, securityBounty));
  const sha = String(revision).padStart(64, "0");
  if (revision === 1) {
    await db.batch([
      db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (?, ?, ?, ?, 'Program revision', ?, ?, ?)").bind(projectId, revision, manifest, sha, actorId, actorId === null ? null : `member-${actorId}`, at),
      db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', ?, ?, ?, ?, ?)").bind(projectId, revision, manifest, sha, at, at),
    ]);
    return;
  }
  await db.batch([
    db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, actor_github_id, actor_github_login, created_at) VALUES (?, ?, ?, ?, 'Program revision', ?, ?, ?)").bind(projectId, revision, manifest, sha, actorId, actorId === null ? null : `member-${actorId}`, at),
    db.prepare("UPDATE projects SET revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?").bind(revision, manifest, sha, at, projectId),
  ]);
}

function viewOf(state: Program): View {
  return {
    project: state.project,
    projectRevision: state.projectRevision,
    offer: { ...state.offer, asset: modelAssetOf(state.offer.asset) },
    revision: state.revision,
    publishedAt: state.publishedAt,
    revisions: state.revisions,
    administrators: state.administrators,
    feeOnTop: state.feeOnTop,
  };
}

async function currentProgram(): Promise<Program | undefined> {
  if (world.project === "") return undefined;
  return (await runtime.runPromise(programOf(world.project))).program;
}

async function dispatched(event: Event, by: number): Promise<Outcome> {
  if (event.type === "bindProject") {
    if (world.project !== "" || event.project === "") return "refused";
    await runtime.runPromise(configuredProgram(event.project));
    world.project = event.project;
    await storeRevision(event.project, undefined, null, new Date(epoch).toISOString());
    return "accepted";
  }
  if (event.type === "observeProjectRevision") {
    if (!Number.isSafeInteger(event.projectRevision) || event.projectRevision <= world.projectRevision) return "refused";
    world.projectRevision = event.projectRevision;
    if (world.project !== "") await storeRevision(world.project, world.previousTerms, null, new Date(epoch).toISOString());
    return "accepted";
  }
  if (event.type === "observeFunding") {
    if (by !== fundingObserver || event.nowMs < event.snapshot.observedAt || event.snapshot.observedAt < world.fundingObservedAt || !validLimbs(event.snapshot.free)) return "refused";
    world.fundingObservedAt = event.snapshot.observedAt;
    const free = minorOf(event.snapshot.free);
    const verified = event.snapshot.finalized && event.snapshot.asset === event.offer.asset && event.offer.asset !== "" && event.nowMs - event.snapshot.observedAt <= snapshotMaxAgeMs && free > 0n;
    world.funds = !verified ? undefined : {
      currency: event.snapshot.asset === "eurc" ? "EURC" : "USDC",
      decimals: 6,
      network: "base",
      freeMinor: free.toString(),
      availableMinor: free.toString(),
      snapshotAt: iso(event.snapshot.observedAt),
      assetAddress: event.snapshot.asset === "eurc" ? eurcBase : usdcBase,
      deploymentNetwork: "base-mainnet",
    };
    return "accepted";
  }
  if (event.type === "recordEarlierProgram") {
    const loaded = await currentProgram();
    if (loaded === undefined || by !== earlierRecord || world.previousTerms !== undefined || loaded.revision !== 0) return "refused";
    const draft = termsOf({ status: "Unpublished", policy: "AfterApproval", eligibility: "InScopeSecurity", gross: [100], split: "StandardSplit", asset: "usdc", excludedFindings: [] }, administrator, ++world.publishSeq);
    world.previousTerms = draft;
    await storeRevision(world.project, draft, null, new Date(epoch).toISOString());
    return "accepted";
  }
  if (event.type === "approveFullSplit") {
    const loaded = await currentProgram();
    if (loaded === undefined || world.project !== platformProject || !loaded.administrators.includes(by)) return "refused";
    const next = loaded.revision + 1;
    if (world.approvedRevisions.has(next)) return "refused";
    world.approvedRevisions.add(next);
    return "accepted";
  }
  const loaded = await currentProgram();
  if (loaded === undefined || by <= 0 || event.owner.actor !== by || event.owner.project !== world.project || event.owner.projectRevision !== world.projectRevision || event.nowMs <= 0) return "refused";
  if (event.offer.split === "FullAward" && !world.approvedRevisions.has(loaded.revision + 1)) return "refused";
  if (event.offer.status === "Unpublished") return "refused";
  clock.set(epoch + event.nowMs);
  const nextTerms = termsOf(event.offer, by, ++world.publishSeq);
  const request: ProgramChange = {
    projectId: world.project,
    actor: { githubId: String(by), login: by === administrator ? "administrator" : `member-${by}` },
    administrator: by === administrator,
    canManageContacts: true,
    creating: false,
    previous: manifestOf(world.project, world.previousTerms),
    next: manifestOf(world.project, nextTerms),
  };
  const exit = await runtime.runPromiseExit(Effect.gen(function* () {
    const publication = yield* SecurityProgramPublication;
    return yield* publication.publish(request);
  }));
  if (Exit.isFailure(exit)) {
    const error = Cause.squash(exit.cause);
    if (error instanceof ProgramRefused) return "refused";
    throw error;
  }
  world.previousTerms = exit.value.securityBounty;
  await storeRevision(world.project, exit.value.securityBounty, String(by), iso(event.nowMs));
  return "accepted";
}

async function observed(): Promise<View> {
  const loaded = await currentProgram();
  if (loaded === undefined) {
    return {
      project: "",
      projectRevision: world.projectRevision,
      offer: { status: "Unpublished", policy: "AfterApproval", eligibility: "InScopeSecurity", gross: [0], split: "FeeOnTop", asset: "", excludedFindings: [] },
      revision: 0,
      publishedAt: 0,
      revisions: [],
      administrators: [administrator],
      feeOnTop: true,
    };
  }
  return {
    ...viewOf(loaded),
    projectRevision: world.projectRevision,
    publishedAt: loaded.publishedAt === 0 ? 0 : loaded.publishedAt - epoch,
  };
}

export const driver: Driver<View> & AsyncDisposable = {
  reset: () => {
    memory.reset();
    world = fresh();
    clock.set(epoch);
  },
  dispatch: (_key, event: Event, by) => dispatched(event, Number(by)),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options<View> = {
  view: viewOf,
  keys: ["program"],
  walks: 8,
  steps: 14,
};
