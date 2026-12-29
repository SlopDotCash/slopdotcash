// spec/backend/projectComposition.md, "The composed state keeps the two machines' shared facts equal"; spec/backend/projectComposition.md, "Account bans and registry conflicts refuse new projects and owner writes"; spec/backend/projectComposition.md, "Activation needs current clearance and no restriction, and owner writes need a clear project"; spec/backend/projectComposition.md, "Flags, restrictions and reinstatement change the registry only through their revisions"; spec/backend/projectComposition.md, "Payout exclusions change only with a revision and only for later months"
import { createHash } from "node:crypto";
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { D1, DatabaseFailure, d1, sql } from "@repo/platform/d1";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { Notices } from "@repo/ports/operations";
import { type ActiveRestriction, EnforcementRows } from "@repo/ports/security";
import type { Driver, Options } from "../../gen/backend__projectComposition.conformance.ts";
import type { AccountStanding, Event, Registry, RegistryObservation, RegistryRead } from "../../gen/backend__projectComposition.ts";
import type { ConsentChoice, Creation, Exception, License, OwnerChange, Participation, RewardPromise, ShareEntry, Status, Tier, VaultRecords } from "../../gen/backend__projects.ts";
import type { Enforcement } from "../../gen/security__enforcement.ts";
import type { Exclusion, Relationship } from "../../gen/settlement__payoutExclusions.ts";
import { type Manifest, type ManifestRepository, type PayoutExclusion, type ShareRecord } from "../../src/projects/store/rows.vibe";
import { type Action, type Recorded, loadProject, send } from "../../src/projects/store/store.vibe";

type Outcome = "accepted" | "refused";

const PROJECT = "comp-project";
const CONFLICT_PROJECT = "comp-conflict";
const CREATION_APP = "app-comp-create";
const UPDATE_APP = "app-comp-update";
const ADMINS = [5, 6, 7];
const MODERATORS = [5, 6];
const EPOCH = Date.UTC(2026, 10, 1);
const AT = new Date(EPOCH).toISOString();

const INITIAL_SECURITY: Enforcement = {
  projectId: 1,
  repositories: [1],
  original: [1],
  frozen: [],
  identities: {},
  creator: 0,
  steward: 0,
  revision: 0,
  administrators: ADMINS,
  moderators: MODERATORS,
  restriction: "Clear",
  epoch: 0,
  restrictedBy: [],
  appeal: "NoAppeal",
  appellants: [],
  revisionPending: false,
  findings: [],
  reviewedFindings: [],
  accountBans: [],
  liveBans: [],
  seq: 0,
  assessmentIds: [],
  latest: {},
  recorded: [],
  unverified: [],
  pinReads: [],
  flags: [],
  withdrawn: [],
  resolved: [],
  clockDay: 0,
  grants: [],
  activeGrant: {},
  exempt: [],
  revocations: [],
  journal: [],
  notices: [],
};

const INITIAL_SETUP: RegistryObservation = { revision: 0, enforcementGeneration: 0, clearanceGeneration: 0 };

const NETWORK_NAMES: Readonly<Record<number, string>> = { 1: "base", 2: "ethereum", 3: "robinhood", 4: "solana" };
const RELATIONSHIPS: Readonly<Record<Relationship, PayoutExclusion["relationship"]>> = {
  ProjectOwner: "owner",
  FundedEmployee: "funded-employee",
  RelatedParty: "related-party",
};
const PARTICIPATION_TEXT: Readonly<Record<Participation, string>> = {
  OpenParticipation: "open",
  Archived: "archived",
  PermissionRequired: "permission-required",
};
const STATUS_TEXT: Readonly<Record<Status, string>> = { Active: "active", Paused: "paused" };
const TIER_TEXT: Readonly<Record<Tier, string>> = { Community: "community", Featured: "featured", Retired: "retired" };

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(EPOCH);

interface World {
  setupRead: RegistryObservation;
  updateInserted: boolean;
  updateCancelledEarly: boolean;
  activeRestrictions: ActiveRestriction[];
  failBanReads: Set<string>;
  banSeq: number;
  assetOrder: Map<number, string>;
}

const fresh = (): World => ({
  setupRead: { ...INITIAL_SETUP },
  updateInserted: false,
  updateCancelledEarly: false,
  activeRestrictions: [],
  failBanReads: new Set(),
  banSeq: 0,
  assetOrder: new Map([[1, "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"]]),
});

let world = fresh();

const baseD1 = d1(db);
const wrappedD1 = Layer.effect(D1, Effect.gen(function* () {
  const inner = yield* D1;
  return {
    all: (statement) => {
      if (world.failBanReads.size > 0 && statement.text.includes("project_maintainer_bans")) {
        const target = String(statement.params[0] ?? "");
        if (world.failBanReads.has(target)) return Effect.fail(new DatabaseFailure({ operation: "all", message: "ban read unavailable" }));
      }
      return inner.all(statement);
    },
    run: (statement) => inner.run(statement),
    batch: (statements) => inner.batch(statements),
  };
})).pipe(Layer.provide(baseD1));

const enforcementLayer = Layer.succeed(EnforcementRows, {
  scope: (projectId) => Effect.succeed({
    version: sql`COALESCE((SELECT CAST(version AS TEXT) FROM _driver_enforcement WHERE project_id = ${projectId}), '0')`,
    reads: [sql`SELECT state_json FROM _driver_enforcement WHERE project_id = ${projectId}`],
  }),
  decode: (_projectId, found) => Effect.sync(() => {
    const row = found[0]?.[0];
    if (row !== undefined && typeof row.state_json === "string") return JSON.parse(row.state_json) as Enforcement;
    return INITIAL_SECURITY;
  }),
  writes: (change) => Effect.succeed([
    sql`INSERT INTO _driver_enforcement (project_id, version, state_json) VALUES (${change.projectId}, 1, ${JSON.stringify(change.after)})
      ON CONFLICT(project_id) DO UPDATE SET version = version + 1, state_json = excluded.state_json`,
  ]),
  generation: () => Effect.succeed(sql`COALESCE((SELECT SUM(version) FROM _driver_enforcement), 0)`),
  restrictions: () => Effect.sync(() => world.activeRestrictions),
  recordedAt: () => Effect.succeed(undefined),
  reinstatement: () => Effect.succeed({ pins: [], evidence: [] }),
});

const noticesLayer = Layer.succeed(Notices, {
  statements: () => Effect.succeed([]),
  fanout: () => Effect.succeed([]),
  payoutRecipient: () => Effect.succeed(""),
});

const runtime = ManagedRuntime.make(Layer.mergeAll(
  wrappedD1,
  webCrypto,
  clock.layer,
  Layer.orDie(rolesFrom({ ADMIN_GITHUB_IDS: ADMINS.join(","), PROJECT_MODERATOR_GITHUB_IDS: MODERATORS.join(",") })),
  enforcementLayer,
  noticesLayer,
));

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function repoKey(id: number): string {
  return `owner/repo-${id}`;
}

function cycleText(month: number): string {
  const year = Math.floor(month / 100);
  const mm = month % 100;
  return `${year}-${String(mm).padStart(2, "0")}`;
}

function periodText(period: number): string | null {
  if (period === 0) return null;
  if (period < 0) return "invalid";
  return cycleText(period);
}

function dateOfMonth(month: number): string {
  const year = Math.floor(month / 100);
  const mm = Math.max(1, Math.min(12, month % 100));
  return `${year}-${String(mm).padStart(2, "0")}-01`;
}

function exclusionsJson(entries: ReadonlyArray<Exclusion>): ReadonlyArray<PayoutExclusion> {
  return entries.map((entry) => ({
    actorId: String(entry.actor),
    relationship: RELATIONSHIPS[entry.relationship],
    fromCycle: periodText(entry.fromPeriod) ?? "0000-00",
    untilCycle: periodText(entry.untilPeriod),
  }));
}

function shareHistoryJson(entries: ReadonlyArray<ShareEntry>): ReadonlyArray<ShareRecord> {
  return entries.map((entry) => ({
    throughCycle: cycleText(entry.throughMonth),
    basisPoints: entry.basisPoints,
  }));
}

function addressForAsset(network: number, assetKey: number): string {
  const known = world.assetOrder.get(assetKey);
  if (known !== undefined) return known;
  const created = network === 4
    ? `Asset${assetKey}1111111111111111111111111111111111`
    : `0x${createHash("sha256").update(`asset:${assetKey}`).digest("hex").slice(0, 40)}`;
  world.assetOrder.set(assetKey, created);
  return created;
}

function licenseJson(license: License): Manifest["terms"]["repositoryLicense"] {
  const spdx = license.terms === "SpdxLicense" ? "MIT" : license.terms === "MixedTerms" ? "mixed" : "unknown";
  return {
    state: license.terms === "UnknownTerms" ? "unverified" : "verified",
    spdx,
    url: license.url > 0 ? "https://github.com/owner/repo-1/blob/main/LICENSE" : null,
    commitSha: license.commit > 0 ? "a".repeat(40) : null,
    fileSha256: license.digest > 0 ? "b".repeat(64) : null,
  };
}

function contributionJson(complete: boolean): Manifest["contribution"] {
  if (!complete) return undefined;
  return {
    approvedScope: "Bug fixes and documented features.",
    contributionGuide: "One pull request per change.",
    supportedTasks: "Reproducible fixes.",
    requiredTests: "Run tests.",
    reviewExpectations: "Keep diffs small.",
    securityContact: "security@example.org",
    closurePolicy: "Close duplicates.",
    maintainerNotes: "",
  };
}

function slopbotJson(consent: "Absent" | "Enabled" | "Disabled"): Manifest["slopbot"] {
  if (consent === "Absent") return undefined;
  return { automaticClosure: consent === "Enabled" };
}

function consentAfter(previous: "Absent" | "Enabled" | "Disabled", choice: ConsentChoice): "Absent" | "Enabled" | "Disabled" {
  if (choice === "ConsentUntouched") return previous;
  return choice === "ConsentChecked" ? "Enabled" : "Disabled";
}

function creationConsent(creation: Creation): "Absent" | "Enabled" | "Disabled" {
  return creation.fundingChoice === "OrdinarySetup" && creation.closureChecked ? "Enabled" : "Absent";
}

function rewardJson(input: {
  readonly promise: RewardPromise;
  readonly network: number;
  readonly funded: boolean;
  readonly exclusions: ReadonlyArray<Exclusion>;
  readonly shareHistory: ReadonlyArray<ShareEntry>;
  readonly bump?: number;
}): Manifest["reward"] {
  const chain = NETWORK_NAMES[input.network] ?? "base";
  const cap = input.promise.monthlyAmount > 0 ? String(1_000_000 + (input.bump ?? 0)) : "0";
  return {
    kind: input.promise.monthlyPool ? "monthly-pool" : "bounty-only",
    chain,
    fundingState: input.funded ? "committed" : "pledged",
    committedMinor: input.funded ? "1" : "0",
    monthlyCapMinor: cap,
    paymentMode: "disabled",
    ...(input.promise.honor === "HonorOmitted" ? {} : { honorSystem: input.promise.honor === "HonorTrue" }),
    maintainerShare: input.promise.share,
    maintainerShareHistory: shareHistoryJson(input.shareHistory),
    payoutExclusions: exclusionsJson(input.exclusions),
  };
}

function buildManifest(input: {
  readonly id: string;
  readonly status: Status;
  readonly tier: Tier;
  readonly steward: number;
  readonly participation: Participation;
  readonly repositories: ReadonlyArray<{ readonly id: number; readonly branch?: string; readonly countsFrom?: string }>;
  readonly fieldsComplete: boolean;
  readonly consent: "Absent" | "Enabled" | "Disabled";
  readonly license: License;
  readonly network: number;
  readonly asset: number;
  readonly funded: boolean;
  readonly vaults: VaultRecords;
  readonly promise: RewardPromise;
  readonly exclusions: ReadonlyArray<Exclusion>;
  readonly shareHistory: ReadonlyArray<ShareEntry>;
  readonly bump?: number;
}): Manifest {
  const primary = input.repositories[0]?.id ?? 1;
  const networkName = NETWORK_NAMES[input.network] ?? "base";
  const repos: ManifestRepository[] = input.repositories.map((entry, idx) => ({
    id: repoKey(entry.id),
    githubId: String(entry.id),
    nodeId: `R_${entry.id}`,
    ...(idx === 0 && entry.branch !== undefined ? { integrationBranch: entry.branch } : {}),
    ...(entry.countsFrom !== undefined ? { countsFrom: entry.countsFrom } : {}),
  }));
  const address = addressForAsset(input.network, input.asset);
  return {
    id: input.id,
    status: STATUS_TEXT[input.status],
    listingTier: TIER_TEXT[input.tier],
    participation: { state: PARTICIPATION_TEXT[input.participation] },
    steward: { github: { actorId: String(Math.max(1, input.steward)), nodeId: `U_${Math.max(1, input.steward)}`, login: `member-${Math.max(1, input.steward)}` } },
    authority: { repositoryId: String(primary), repositoryNodeId: `R_${primary}` },
    terms: { repositoryLicense: licenseJson(input.license) },
    ...(input.fieldsComplete ? { contribution: contributionJson(true) } : {}),
    ...(input.consent === "Absent" ? {} : { slopbot: slopbotJson(input.consent) }),
    repositories: repos,
    ...(input.asset === 1 && input.network === 1 ? {} : { rewardAsset: { network: networkName, address, decimals: 6 } }),
    reward: rewardJson({ promise: input.promise, network: input.network, funded: input.funded, exclusions: input.exclusions, shareHistory: input.shareHistory, bump: input.bump }),
    ...(input.vaults.ordinary ? { escrow: { deployments: [{}] } } : {}),
    ...(input.vaults.bounty ? { securityBounty: { settlement: { deployments: [{}] } } } : {}),
    funding: {},
  };
}

function manifestFromCreation(creation: Creation, exclusions: ReadonlyArray<Exclusion>): Manifest {
  return buildManifest({
    id: PROJECT,
    status: "Paused",
    tier: "Community",
    steward: creation.facts.owner,
    participation: "OpenParticipation",
    repositories: [{ id: creation.facts.repository, branch: creation.facts.branch > 0 ? `branch-${creation.facts.branch}` : "" }],
    fieldsComplete: creation.fieldsComplete,
    consent: creationConsent(creation),
    license: creation.license,
    network: 1,
    asset: 1,
    funded: false,
    vaults: { ordinary: false, bounty: false },
    promise: creation.reward,
    exclusions,
    shareHistory: creation.shareHistory,
  });
}

function unlistedFromOpening(repository: number, branch: number, owner: number): Manifest {
  const manifest = buildManifest({
    id: PROJECT,
    status: "Paused",
    tier: "Retired",
    steward: owner,
    participation: "OpenParticipation",
    repositories: [{ id: repository, branch: `branch-${branch}` }],
    fieldsComplete: false,
    consent: "Absent",
    license: { terms: "UnknownTerms", url: 0, commit: 0, digest: 0 },
    network: 1,
    asset: 1,
    funded: false,
    vaults: { ordinary: false, bounty: false },
    promise: { monthlyPool: true, monthlyAmount: 0, honor: "HonorOmitted", share: 0 },
    exclusions: [],
    shareHistory: [],
  });
  return { ...manifest, listingTier: "unlisted", funding: { addresses: [] } };
}

async function currentManifest(): Promise<Manifest | undefined> {
  const found = await db.prepare("SELECT manifest FROM projects WHERE id = ?").bind(PROJECT).all();
  const row = found.results[0];
  if (row === undefined || typeof row.manifest !== "string") return undefined;
  return JSON.parse(row.manifest) as Manifest;
}

function branchNumberOf(manifest: Manifest | undefined): number {
  const name = manifest?.repositories[0]?.integrationBranch ?? "";
  if (name === "") return 0;
  const match = /^branch-([0-9]+)$/u.exec(name);
  return match === null ? 1 : Number(match[1]);
}

async function seedPendingCreation(): Promise<void> {
  const initialManifest = buildManifest({
    id: PROJECT,
    status: "Paused",
    tier: "Community",
    steward: 1,
    participation: "OpenParticipation",
    repositories: [{ id: 1, branch: "branch-1" }],
    fieldsComplete: true,
    consent: "Disabled",
    license: { terms: "SpdxLicense", url: 1, commit: 1, digest: 1 },
    network: 1,
    asset: 1,
    funded: false,
    vaults: { ordinary: false, bounty: false },
    promise: { monthlyPool: true, monthlyAmount: 1, honor: "HonorOmitted", share: 0 },
    exclusions: [],
    shareHistory: [],
  });
  const text = JSON.stringify(initialManifest);
  await db.prepare("INSERT INTO project_applications (id, project_id, repository_key, manifest, manifest_sha256, acceptance_criteria, applicant_github_id, applicant_github_login, submitted_at, status, admin_notification, expected_revision, referrer_github_id, referrer_github_login) VALUES (?, ?, ?, ?, ?, 'conformance criteria', '1', 'member-1', ?, 'pending', 'pending', NULL, '3', 'member-3')")
    .bind(CREATION_APP, PROJECT, repoKey(1), text, sha256(text), AT).run();
}

async function ensureUpdateApplication(): Promise<void> {
  if (world.updateInserted) return;
  const pending = await db.prepare("SELECT status FROM project_applications WHERE id = ?").bind(CREATION_APP).all();
  if (pending.results[0]?.status === "pending") return;
  const text = JSON.stringify(buildManifest({
    id: PROJECT,
    status: "Paused",
    tier: "Community",
    steward: 1,
    participation: "OpenParticipation",
    repositories: [{ id: 1, branch: "branch-1" }],
    fieldsComplete: true,
    consent: "Disabled",
    license: { terms: "SpdxLicense", url: 1, commit: 1, digest: 1 },
    network: 1,
    asset: 1,
    funded: false,
    vaults: { ordinary: false, bounty: false },
    promise: { monthlyPool: true, monthlyAmount: 1, honor: "HonorOmitted", share: 0 },
    exclusions: [],
    shareHistory: [],
  }));
  if (world.updateCancelledEarly) {
    await db.prepare("INSERT INTO project_applications (id, project_id, repository_key, manifest, manifest_sha256, acceptance_criteria, applicant_github_id, applicant_github_login, submitted_at, status, admin_notification, decided_at, decided_by_github_id, decided_by_github_login, decision_reason, applicant_cancelled_at, expected_revision) VALUES (?, ?, ?, ?, ?, 'conformance update', '2', 'member-2', ?, 'rejected', 'pending', ?, '2', 'member-2', 'Cancelled by applicant', ?, 1)")
      .bind(UPDATE_APP, PROJECT, repoKey(1), text, sha256(text), AT, AT, AT).run();
  } else {
    await db.prepare("INSERT INTO project_applications (id, project_id, repository_key, manifest, manifest_sha256, acceptance_criteria, applicant_github_id, applicant_github_login, submitted_at, status, admin_notification, expected_revision) VALUES (?, ?, ?, ?, ?, 'conformance update', '2', 'member-2', ?, 'pending', 'pending', 1)")
      .bind(UPDATE_APP, PROJECT, repoKey(1), text, sha256(text), AT).run();
  }
  world.updateInserted = true;
}

async function syncBan(githubId: number, state: "NotBanned" | "AccountBanned" | "BanUnavailable"): Promise<void> {
  if (githubId <= 0) return;
  const id = String(githubId);
  world.failBanReads.delete(id);
  if (state === "BanUnavailable") {
    world.failBanReads.add(id);
    return;
  }
  const active = await db.prepare("SELECT b.enforcement_id, e.project_id FROM project_maintainer_bans b JOIN project_enforcements e ON e.id = b.enforcement_id WHERE b.github_id = ? AND NOT EXISTS (SELECT 1 FROM project_account_reinstatements r WHERE r.ban_enforcement_id = b.enforcement_id AND r.github_id = b.github_id)").bind(id).all();
  if (state === "NotBanned") {
    for (const row of active.results) {
      const seq = ++world.banSeq;
      const enfId = `enf_rel_${String(seq).padStart(6, "0")}`;
      const banProjectId = String(row.project_id);
      await db.batch([
        db.prepare("INSERT INTO project_enforcements (id, project_id, sequence, action, state_after, appeal_after, reason, evidence_reference, repository_github_id, repository_keys, actor_github_id, actor_github_login, system_issuer, actor_role, decision_source, before_revision, before_manifest_sha256, after_revision, after_manifest_sha256, result, created_at) VALUES (?, ?, 3, 'reinstate_accounts', 'banned', 'none', 'sync', 'driver', '999999', '[\"owner/ban-source\"]', '6', 'member-6', NULL, 'project-moderator', 'admin-panel', 1, ?, NULL, NULL, 'no_revision_needed', ?)").bind(enfId, banProjectId, "0".repeat(64), AT),
        db.prepare("INSERT INTO project_account_reinstatements (enforcement_id, ban_enforcement_id, github_id) VALUES (?, ?, ?)").bind(enfId, String(row.enforcement_id), id),
      ]);
    }
    return;
  }
  if (active.results.length > 0) return;
  const seq = ++world.banSeq;
  const banProjectId = `comp-ban-${seq}`;
  const text = JSON.stringify({ id: banProjectId, status: "paused", listingTier: "community", authority: { repositoryId: String(900000 + seq) }, repositories: [{ id: `owner/${banProjectId}` }] });
  const digest = sha256(text);
  const serviceId = `enf_svc_${String(seq).padStart(6, "0")}`;
  const banId = `enf_ban_${String(seq).padStart(6, "0")}`;
  const issuer = JSON.stringify({ kind: "vetting-service", keySha256: "a".repeat(64), assessmentId: `va-${seq}`, policyVersion: "1", rule: "confirmed-malice" });
  await db.batch([
    db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'ban source', ?)").bind(banProjectId, text, digest, AT),
    db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'paused', 1, ?, ?, ?, ?)").bind(banProjectId, text, digest, AT, AT),
    db.prepare("INSERT INTO project_enforcements (id, project_id, sequence, action, state_after, appeal_after, reason, evidence_reference, repository_github_id, repository_keys, actor_github_id, actor_github_login, system_issuer, actor_role, decision_source, before_revision, before_manifest_sha256, after_revision, after_manifest_sha256, result, created_at) VALUES (?, ?, 1, 'ban', 'banned', 'none', 'confirmed malice', 'driver', ?, ?, NULL, NULL, ?, 'vetting-service', 'standing-rule', 1, ?, NULL, NULL, 'no_revision_needed', ?)").bind(serviceId, banProjectId, String(900000 + seq), JSON.stringify([`owner/${banProjectId}`]), issuer, digest, AT),
    db.prepare("INSERT INTO project_enforcements (id, project_id, sequence, action, state_after, appeal_after, reason, evidence_reference, repository_github_id, repository_keys, actor_github_id, actor_github_login, system_issuer, actor_role, decision_source, before_revision, before_manifest_sha256, after_revision, after_manifest_sha256, result, created_at) VALUES (?, ?, 2, 'ban', 'banned', 'none', 'sync', 'driver', ?, ?, '5', 'member-5', NULL, 'project-moderator', 'admin-panel', 1, ?, NULL, NULL, 'no_revision_needed', ?)").bind(banId, banProjectId, String(900000 + seq), JSON.stringify([`owner/${banProjectId}`]), digest, AT),
    db.prepare("INSERT INTO project_maintainer_bans (enforcement_id, github_id, github_login) VALUES (?, ?, ?)").bind(banId, id, `member-${id}`),
  ]);
}

async function syncAccount(account: AccountStanding): Promise<void> {
  await syncBan(account.actor, account.actorBan);
  if (account.steward !== account.actor) await syncBan(account.steward, account.stewardBan);
}

async function syncRegistryReads(reads: ReadonlyArray<RegistryRead>): Promise<void> {
  const restrictions: ActiveRestriction[] = [];
  const listedRepos = new Set<number>();
  for (const read of reads) {
    if (read.restricted) {
      restrictions.push({ projectId: CONFLICT_PROJECT, repositoryGithubId: String(read.repository), repositoryKeys: [repoKey(read.repository)] });
    }
    if (read.listedBy !== 0) listedRepos.add(read.repository);
  }
  world.activeRestrictions = restrictions;
  await db.prepare("DELETE FROM project_repositories WHERE project_id = ?").bind(CONFLICT_PROJECT).run();
  if (listedRepos.size > 0) {
    const existing = await db.prepare("SELECT 1 FROM projects WHERE id = ?").bind(CONFLICT_PROJECT).all();
    if (existing.results.length === 0) {
      const text = JSON.stringify({ id: CONFLICT_PROJECT, status: "paused", listingTier: "community", authority: { repositoryId: "888888" }, repositories: [{ id: "owner/conflict-base" }] });
      const digest = sha256(text);
      await db.batch([
        db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'conflict', ?)").bind(CONFLICT_PROJECT, text, digest, AT),
        db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'paused', 1, ?, ?, ?, ?)").bind(CONFLICT_PROJECT, text, digest, AT, AT),
      ]);
    }
    for (const repo of listedRepos) {
      await db.prepare("INSERT OR IGNORE INTO project_repositories (repository_key, project_id) VALUES (?, ?)").bind(repoKey(repo), CONFLICT_PROJECT).run();
    }
  }
}

async function initDb(): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS _driver_enforcement (project_id TEXT PRIMARY KEY, version INTEGER NOT NULL, state_json TEXT NOT NULL)");
  await seedPendingCreation();
}

await initDb();

function prospectiveShare(current: Registry["project"], share: number): ShareEntry[] {
  if (share === current.share || current.shareHistory.some((entry) => entry.throughMonth >= current.month)) return current.shareHistory;
  return current.shareHistory.concat([{ throughMonth: current.month, basisPoints: current.share }]);
}

function currentBump(base: Manifest): number {
  const cap = Number(base.reward.monthlyCapMinor ?? "0");
  return Number.isFinite(cap) && cap >= 1_000_000 ? cap - 1_000_000 : 0;
}

function ownerChangeManifest(current: Registry, base: Manifest, change: OwnerChange, exclusions: ReadonlyArray<Exclusion>): Manifest {
  const priorRepos = base.repositories.map((entry, idx) => ({
    id: idx === 0 ? Number(base.authority.repositoryId) : Number(entry.githubId ?? 0),
    branch: idx === 0 ? entry.integrationBranch : undefined,
    countsFrom: entry.countsFrom,
  }));
  const appended = change.appends.map((item) => ({ id: item.facts.repository }));
  const bump = change.financial ? currentBump(base) + 1 : currentBump(base);
  return buildManifest({
    id: PROJECT,
    status: current.project.status,
    tier: current.project.tier,
    steward: current.project.steward,
    participation: current.project.participation,
    repositories: [...priorRepos, ...appended],
    fieldsComplete: change.fieldsComplete,
    consent: consentAfter(current.project.consent, change.consent),
    license: current.project.license,
    network: change.network,
    asset: change.asset,
    funded: current.project.funded,
    vaults: current.project.vaults,
    promise: change.reward,
    exclusions,
    shareHistory: prospectiveShare(current.project, change.reward.share),
    bump,
  });
}

function adminReviseManifest(base: Manifest, exception: Exception, exclusions: ReadonlyArray<Exclusion>): Manifest {
  const priorRepos = base.repositories.map((entry, idx) => ({
    id: idx === 0 ? Number(base.authority.repositoryId) : Number(entry.githubId ?? 0),
    branch: idx === 0 ? entry.integrationBranch : undefined,
    countsFrom: entry.countsFrom,
  }));
  const appended = exception.appended.map((item) => ({ id: item.repositoryId, countsFrom: dateOfMonth(item.month) }));
  const bump = exception.financial ? currentBump(base) + 1 : currentBump(base);
  return buildManifest({
    id: PROJECT,
    status: exception.status,
    tier: exception.tier,
    steward: exception.steward,
    participation: exception.participation,
    repositories: [...priorRepos, ...appended],
    fieldsComplete: exception.fieldsComplete,
    consent: exception.consent,
    license: exception.license,
    network: exception.network,
    asset: exception.asset,
    funded: exception.funded,
    vaults: exception.vaults,
    promise: exception.reward,
    exclusions,
    shareHistory: exception.shareHistory,
    bump,
  });
}

function sameExclusions(left: ReadonlyArray<Exclusion>, right: ReadonlyArray<Exclusion>): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function actorOf(id: number) {
  return id > 0 ? { githubId: String(id), login: `member-${id}` } : undefined;
}

const SYSTEM_RETIRE_EVENTS = new Set(["quarantine", "ban", "decideMalice", "settleRestrictionRevision", "reinstate", "reinstateFlagPause", "flag", "recordResult"]);

async function runAction(action: Action): Promise<{ readonly outcome: Outcome; readonly after?: Registry }> {
  const exit = await runtime.runPromiseExit(send({ ...action, setupRead: world.setupRead }));
  if (Exit.isSuccess(exit)) return { outcome: "accepted", after: exit.value.after };
  const error = Cause.squash(exit.cause);
  const tag = typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string" ? error._tag : "";
  if (tag === "Rejected" || tag === "NotAnEvent") return { outcome: "refused" };
  throw error;
}

async function dispatched(event: Event, by: number): Promise<Outcome> {
  if (event.type === "cancelUpdate" && !world.updateInserted) {
    if (by !== 2) return "refused";
    world.updateCancelledEarly = true;
    return "accepted";
  }

  const current = (await runtime.runPromise(loadProject(PROJECT))).state;
  const base = await currentManifest();

  if (event.type === "create") {
    if (event.account.actor !== by || event.account.steward !== event.creation.facts.owner || event.registry.repository !== 1) return "refused";
    await syncAccount(event.account);
    await syncRegistryReads([event.registry]);
    const manifest = manifestFromCreation(event.creation, event.exclusions);
    const referrer = event.creation.referrer > 0 ? { githubId: String(event.creation.referrer), login: `member-${event.creation.referrer}` } : undefined;
    const result = await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(manifest), reason: "Created", actor: actorOf(by) },
      ...(referrer === undefined ? {} : { referrer }),
    });
    if (result.outcome === "accepted") await ensureUpdateApplication();
    return result.outcome;
  }

  if (event.type === "openUnlisted") {
    const { facts } = event.opening;
    if (event.account.actor !== by || event.account.steward !== facts.owner || event.registry.repository !== 1) return "refused";
    await syncAccount(event.account);
    await syncRegistryReads([event.registry]);
    const manifest = unlistedFromOpening(facts.repository, facts.branch, facts.owner);
    return (await runAction({ projectId: PROJECT, event, by, revision: { manifestText: JSON.stringify(manifest), reason: "Opened", actor: actorOf(by) } })).outcome;
  }

  if (event.type === "listUnlisted") {
    if (event.account.actor !== by || event.account.steward !== event.creation.facts.owner || event.registry.repository !== 1) return "refused";
    await syncAccount(event.account);
    await syncRegistryReads([event.registry]);
    const manifest = manifestFromCreation(event.creation, event.exclusions);
    const referrer = event.creation.referrer > 0 ? { githubId: String(event.creation.referrer), login: `member-${event.creation.referrer}` } : undefined;
    return (await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(manifest), reason: "Listed", actor: actorOf(by) },
      ...(referrer === undefined ? {} : { referrer }),
    })).outcome;
  }

  if (event.type === "publishApplication") {
    if (event.account.actor !== by || event.account.steward !== event.creation.facts.owner || event.registry.repository !== 1) return "refused";
    if (current.project.application !== "ApplicationPending") return "refused";
    await syncAccount(event.account);
    await syncRegistryReads([event.registry]);
    const manifest = manifestFromCreation(event.creation, event.exclusions);
    const text = JSON.stringify(manifest);
    await db.prepare("UPDATE project_applications SET manifest = ?, manifest_sha256 = ?, repository_key = ? WHERE id = ? AND status = 'pending'")
      .bind(text, sha256(text), repoKey(event.creation.facts.repository), CREATION_APP).run();
    const result = await runAction({ projectId: PROJECT, event, by });
    if (result.outcome === "accepted") await ensureUpdateApplication();
    return result.outcome;
  }

  if (event.type === "cancelApplication") {
    const result = await runAction({ projectId: PROJECT, event, by });
    if (result.outcome === "accepted") await ensureUpdateApplication();
    return result.outcome;
  }

  if (event.type === "publishOwnerRevision" || event.type === "publishUpdate") {
    if (current.project.revision === 0 || base === undefined) return "refused";
    if (event.account.actor !== by || event.account.steward !== current.project.steward) return "refused";
    if (event.change.exclusionsChanged !== !sameExclusions(event.exclusions, current.exclusions)) return "refused";
    const matchedReads: RegistryRead[] = [];
    for (const item of event.change.appends) {
      const read = event.appendReads.find((entry) => entry.repository === item.facts.repository);
      if (read === undefined) return "refused";
      matchedReads.push(read);
    }
    await syncAccount(event.account);
    await syncRegistryReads(matchedReads);
    const manifest = ownerChangeManifest(current, base, event.change, event.exclusions);
    const result = await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(manifest), reason: event.type, actor: actorOf(by) },
    });
    return result.outcome;
  }

  if (event.type === "activate") {
    if (current.project.revision === 0 || base === undefined) return "refused";
    if (event.account.actor !== by || event.account.steward !== current.project.steward) return "refused";
    await syncAccount(event.account);
    const result = await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(base), reason: "Activated", actor: actorOf(by) },
    });
    return result.outcome;
  }

  if (event.type === "moveBranch") {
    if (current.project.revision === 0 || base === undefined) return "refused";
    if (event.account.actor !== by || event.account.steward !== current.project.steward) return "refused";
    const currentBranch = branchNumberOf(base);
    if (event.branchChange.target <= 0 || event.branchChange.target === currentBranch) return "refused";
    await syncAccount(event.account);
    const nextManifest: Manifest = {
      ...base,
      repositories: base.repositories.map((entry, idx) => idx === 0 ? { ...entry, integrationBranch: `branch-${event.branchChange.target}` } : entry),
      ...(event.branchChange.fieldsComplete ? { contribution: contributionJson(true) } : { contribution: undefined }),
    };
    const result = await runAction({
      projectId: PROJECT,
      event: { ...event, branchChange: { ...event.branchChange, target: current.project.branch + 1 } },
      by,
      revision: { manifestText: JSON.stringify(nextManifest), reason: "Moved branch", actor: actorOf(by) },
    });
    return result.outcome;
  }

  if (event.type === "registerVault") {
    if (current.project.revision === 0 || base === undefined) return "refused";
    if (event.account.actor !== event.registration.authority.actor || event.account.steward !== current.project.steward) return "refused";
    await syncAccount(event.account);
    const ordinary = event.registration.purpose === "OrdinaryVault";
    const nextManifest: Manifest = {
      ...base,
      ...(ordinary
        ? { escrow: { deployments: [{}] }, reward: { ...base.reward, fundingState: "committed", committedMinor: "1" } }
        : { securityBounty: { settlement: { deployments: [{}] } } }),
    };
    const result = await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(nextManifest), reason: "Vault registered", actor: actorOf(event.registration.authority.actor) },
    });
    return result.outcome;
  }

  if (event.type === "adminRevise") {
    if (current.project.revision === 0 || base === undefined) return "refused";
    const manifest = adminReviseManifest(base, event.exception, event.exclusions);
    const result = await runAction({
      projectId: PROJECT,
      event,
      by,
      revision: { manifestText: JSON.stringify(manifest), reason: "Admin revision", actor: actorOf(by) },
    });
    return result.outcome;
  }

  if (event.type === "advanceMonth") {
    const result = await runAction({ projectId: PROJECT, event, by });
    if (result.outcome === "accepted") {
      clock.set(Date.UTC(Math.floor(event.month / 100), (event.month % 100) - 1, 1));
    }
    return result.outcome;
  }

  if (event.type === "readSetup") {
    const result = await runAction({ projectId: PROJECT, event, by });
    if (result.outcome === "accepted" && result.after !== undefined) world.setupRead = result.after.setupRead;
    return result.outcome;
  }

  const revision: Recorded | undefined = base === undefined
    ? undefined
    : { manifestText: JSON.stringify(base), reason: event.type, actor: SYSTEM_RETIRE_EVENTS.has(event.type) ? undefined : actorOf(by) };
  const result = await runAction({
    projectId: PROJECT,
    event,
    by,
    ...(revision === undefined ? {} : { revision }),
  });
  return result.outcome;
}

async function observed(): Promise<Registry> {
  const loaded = (await runtime.runPromise(loadProject(PROJECT))).state;
  const base = await currentManifest();
  return {
    ...loaded,
    project: {
      ...loaded.project,
      branch: base === undefined ? 0 : branchNumberOf(base),
      ...(world.updateInserted ? {} : { update: world.updateCancelledEarly ? "UpdateCancelled" : "UpdatePending", updateApplicant: 2, updateBase: 1 }),
    },
    setupRead: world.setupRead,
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    clock.set(EPOCH);
    world = fresh();
    await initDb();
  },
  dispatch: (_key, event: Event, by) => dispatched(event, Number(by)),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = {
  keys: ["projectComposition"],
  walks: 8,
  steps: 14,
};
