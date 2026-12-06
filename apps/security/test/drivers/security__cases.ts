// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"; spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"; spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"; spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"; spec/security/cases.md, "An independent moderator upholds or returns the appeal"
import { Cause, Effect, Exit, Layer, ManagedRuntime, Redacted } from "effect";
import type { ExecutionContext, Fetcher } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { D1, type Statement, d1, sql } from "@repo/platform/d1";
import { githubApp } from "@repo/platform/github/app";
import { Refused, outbound, outboundVia } from "@repo/platform/http";
import { Roles } from "@repo/platform/roles";
import { type Handler, database, migrate, startWorker, storage } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { githubFake } from "@repo/platform/testing/github";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { ProjectParticipationLive, SubmissionFeeRatesLive } from "@repo/backend/ports";
import { Authority as RepositoryAuthority, type ProjectView, Registry, Restrictions } from "@repo/ports/backend";
import type { Driver, Options } from "../../gen/security__cases.conformance.ts";
import type { Authority, Award, Event, PrivateCase, ProjectClearance } from "../../gen/security__cases.ts";
import { privateRoute } from "../../src/analysis/route.vibe";
import { AwardClearances } from "../../src/cases/clearance.vibe";
import { caseRecord } from "../../src/cases/rows.vibe";
import { reportDepositSettings } from "../../src/deposit/settings.vibe";
import { claimed, performed, recorded } from "../../src/cases/routes.vibe";
import { caseOf, caseStanding, submission } from "../../src/intake/rows.vibe";
import { revisionEvidence } from "../../src/intake/revision.vibe";
import { githubNumber } from "../../src/privacy/reads.vibe";
import { replaced } from "../../src/screening/store.vibe";
import { type Starter, triageFinished, triageStarted } from "../../src/cases/triage.vibe";
import { reportBucket } from "../../src/privacy/reads.vibe";
import { ReportingPrograms } from "../../src/receipt/program.vibe";
import { caseInsert, slopReceipt } from "../../src/receipt/statements.vibe";
import { allowedAmount } from "../../src/terms/receipt.vibe";
import { feeOnTop } from "../../src/terms/kernel.ts";
import { receiptNotices } from "../support/intake/notices.vibe";

type Outcome = "accepted" | "refused";

const project = "cases-conformance";
const repository = "slop-test/cases";
const mf = startWorker({ d1: { SLOP_DB: "cases-conformance" }, r2: ["SECURITY_REPORTS"] });
const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
const db = await database(mf, "SLOP_DB");

const epoch = Date.UTC(2031, 0, 1);
const span = 10_000_000_000;
const clock = settableClock(epoch);
const github = githubFake({ now: () => clock.now() });
github.world.addOrg({ id: 5000, login: "slop-test" });
github.world.addRepo({ id: 2001, owner: "slop-test", name: "cases" });
github.world.addInstallation({ id: 4403, account: "slop-test", repositories: "all", permissions: { metadata: "read", repository_advisories: "read" } });
const githubUsers = new Set<string>();
const claimAdvisories = new Map<string, { readonly repository: string; readonly ghsa: string }>();
const noAuthority: Authority = { epoch: 0, technical: [], financial: [], moderators: [], banned: [], relatedParties: [], programRestricted: false };

let generation = 0;
let activeKey = "first";
const snapshots = new Map<string, Authority>();
const snapshotOf = (caseKey = activeKey) => snapshots.get(caseKey) ?? noAuthority;
let clearance: ProjectClearance = { caseRevision: 0, firstQualifying: false, rootCauseFree: false, rail: "NoRail" };
let terms: Receive["terms"] | undefined;
const cases = new Map<string, string>();
const starters = new Map<string, Starter>();
let earlierId: string | undefined;

const base = () => epoch + generation * span;
const githubId = (actor: number) => String(5_000_000 + generation * 100 + actor);
const actorOf = (by: unknown) => ({ githubId: githubId(Number(by ?? 0)), login: `member-${githubId(Number(by ?? 0))}`, actorId: `actor-${githubId(Number(by ?? 0))}` });
const ids = (actors: ReadonlyArray<number>) => actors.map(githubId);

const fixture: ProjectView = {
  projectId: project, revision: 1, manifestSha256: "a".repeat(64), rowStatus: "Active", manifestStatus: "Active", listingTier: "Community",
  retirement: "NotRetired", stewardGithubId: "1", stewardAccount: "UserSteward", listing: { fromApplication: false }, repositories: [{ id: "2001", nodeId: "R_cases", fullName: repository, integrationBranch: "main", aliases: [] }], closureConsent: false,
};

const ports = Layer.mergeAll(
  Layer.succeed(Registry, { project: (projectId) => Effect.succeed({ ...fixture, projectId }), byRepository: () => Effect.succeed(undefined), byPath: () => Effect.succeed(undefined), active: () => Effect.succeed([fixture]), pausedProjects: () => Effect.succeed([]), appendVaultRegistration: () => Effect.die(new Error("this test registers no vault")), fence: () => Effect.succeed(sql`1`) }),
  Layer.succeed(RepositoryAuthority, { repository: (read) => Effect.succeed({ ...read, permission: "PermissionDenied" as const, installation: "Installed" as const }) }),
  Layer.succeed(Restrictions, {
    account: (id) => Effect.succeed({ banned: ids(snapshotOf().banned).includes(id) }),
    project: () => Effect.succeed({ restricted: snapshotOf().programRestricted }),
    fence: () => Effect.succeed(sql`SELECT 1`),
    unbanned: (id) => Effect.succeed(ids(snapshotOf().banned).includes(id) ? sql`0` : sql`1`),
  }),
  Layer.succeed(Roles, {
    has: (id, role) => Effect.succeed(role === "moderator" && ids(snapshotOf().moderators).includes(id)),
    isTeam: (id) => Effect.succeed(ids(snapshotOf().moderators).includes(id)),
    snapshot: (role) => Effect.succeed(role === "moderator" ? ids(snapshotOf().moderators) : []),
    ownerSession: () => Effect.succeed(undefined),
  }),
  Layer.succeed(ReportingPrograms, {
    current: (projectId) => Effect.succeed({
      repository: claimRepository(projectId),
      approvers: { technical: ids(snapshotOf().technical), financial: ids(snapshotOf().financial), dispute: ids(snapshotOf().relatedParties.filter((id) => !snapshotOf().technical.includes(id) && !snapshotOf().financial.includes(id))), sponsor: [] },
      status: "open", closesAt: undefined, acknowledgeHours: 0,
    }),
    atReceipt: () => Effect.succeed(terms === undefined ? undefined : { revision: terms.revision, publishedAt: new Date(base() + terms.publishedAt).toISOString(), terms: frozenOf(terms), scoped: terms.scoped, excludedFindings: terms.excludedFindings }),
    unbanned: (id) => Effect.succeed(ids(snapshotOf().banned).includes(id) ? sql`0` : sql`1`),
  }),
  Layer.succeed(AwardClearances, {
    commitment: (request) => Effect.succeed({
      clearance,
      before: request.proposal || clearance.rail !== "DirectRail" ? [] : [sql`INSERT INTO security_direct_awards (case_id, project_id, root_cause_key, terms, gross_base, approved_at) VALUES (${request.caseId}, ${request.projectId}, ${request.rootCauseKey}, ${JSON.stringify(request.terms)}, ${request.grossMinor}, ${request.at})`],
      require: sql`1`,
      unmet: { status: 409, error: "award_changed", message: "The award can no longer be approved. Reload the case." },
    }),
  }),
);

function claimRepository(projectId: string) {
  return projectId.endsWith("-claim-first") || projectId.endsWith("-claim-second") ? `slop-test/${projectId}` : repository;
}

const pointerRevision = 1000;
const projectOf = () => `${project}-g${generation}`;

function manifestOf(projectId: string, lines: ReadonlyArray<string> | undefined) {
  const scope = { includedAssets: [repository], severityRubric: "Conformance severity rubric.", lossDefinition: "Conformance loss definition.", excludedFindings: lines };
  return JSON.stringify({ id: projectId, status: "active", ...(lines === undefined ? {} : { securityBounty: { scope } }) });
}

const storedRevisions = new Map<string, number>();

function storedTerms(receipt: Receive["terms"]): Receive["terms"] {
  if (receipt.revision <= 0) return receipt;
  const lengths = receipt.scoped ? receipt.excludedFindings : [];
  const variant = `${receipt.revision}:${receipt.publishedAt}:${receipt.scoped}:${lengths.join(",")}`;
  const revision = storedRevisions.get(variant) ?? storedRevisions.size + 1;
  storedRevisions.set(variant, revision);
  return { ...receipt, revision };
}

async function seeded(receipt?: Receive["terms"], projectId = projectOf()): Promise<string> {
  const at = new Date(epoch).toISOString();
  const pointer = manifestOf(projectId, undefined);
  const lines = receipt?.scoped ? receipt.excludedFindings.map((length, index) => String(index).padEnd(length, "x")) : undefined;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,?,?,?,'Cases conformance',?)").bind(projectId, pointerRevision, pointer, "a".repeat(64), at),
    db.prepare("INSERT OR IGNORE INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',?,?,?,?,?)").bind(projectId, pointerRevision, pointer, "a".repeat(64), at, at),
    ...(receipt === undefined || receipt.revision <= 0 ? [] : [
      db.prepare("INSERT OR IGNORE INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,?,?,?,'Cases conformance terms',?)").bind(projectId, receipt.revision, manifestOf(projectId, lines), "b".repeat(64), new Date(base() + receipt.publishedAt).toISOString()),
    ]),
  ]);
  return projectId;
}

const viaGitHub: Fetcher = { fetch: (sent) => Promise.resolve(github.handler(sent as unknown as Parameters<Handler>[0])) as unknown as ReturnType<Fetcher["fetch"]> };
const githubLayer = Layer.provide(githubApp({ appId: github.app.id, privateKey: Redacted.make(github.app.privateKeyPem), authority: github.authority }), Layer.mergeAll(outboundVia(viaGitHub), webCrypto, clock.layer));
const pending: Array<Promise<unknown>> = [];
const execution: ExecutionContext = { waitUntil: (work) => { pending.push(work); } };
const services = Layer.mergeAll(d1(db), webCrypto, reportBucket(await storage(mf, "SECURITY_REPORTS")), clock.layer, receiptNotices, ports, Layer.provide(privateRoute({ apiKey: undefined }), Layer.merge(outbound, webCrypto)), githubLayer, outboundVia(viaGitHub), Layer.succeed(Execution, { context: execution }), reportDepositSettings("off"));
const runtime = ManagedRuntime.make(Layer.provideMerge(Layer.mergeAll(SubmissionFeeRatesLive, ProjectParticipationLive), services));
type Services = ManagedRuntime.ManagedRuntime.Services<typeof runtime>;

async function outcome(program: Effect.Effect<unknown, unknown, Services>): Promise<Outcome> {
  const exit = await runtime.runPromiseExit(program);
  if (Exit.isSuccess(exit)) return "accepted";
  const error = Cause.squash(exit.cause);
  if (error instanceof Refused) return "refused";
  if (typeof error === "object" && error !== null && "_tag" in error && ["Rejected", "NotAnEvent", "TriageClosed", "ReplacementLost", "ScreeningMissing", "Conflict"].includes(String(error._tag))) return "refused";
  throw error;
}

type Receive = Extract<Event, { type: "receive" }>;

const minor = (amount: ReadonlyArray<number>) => BigInt(amount.reduceRight((text, limb) => `${text}${String(limb).padStart(3, "0")}`, "")).toString();

function frozenOf(terms: Extract<Event, { type: "receive" }>["terms"]) {
  if (!terms.paidTerms) return undefined;
  const gross = minor(terms.offeredGross);
  const full = terms.split === "FullAward";
  const onTop = terms.split === "FeeOnTop";
  const value = BigInt(gross);
  return {
    grossMinor: gross, researcherMinor: full || onTop ? gross : ((value / 4n) * 3n).toString(), slopMinor: full ? "0" : onTop ? feeOnTop(value).toString() : (value / 4n).toString(),
    ...(full ? { split: { researcherBasisPoints: 10000, slopBasisPoints: 0 } } : onTop ? { split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 } } : {}),
    currency: terms.asset, decimals: 6, capacityAwards: 3,
    ...(terms.eligibility === "InScopeSecurity" ? { eligibility: "in-scope-security" } : {}),
    ...(terms.fundingPolicy === "AfterApproval" ? { fundingPolicy: "after-approval" } : {}),
  };
}

let idempotency = 0;
let memberTick = 0;
const key = () => `cases-driver-${generation}-${String(++idempotency).padStart(8, "0")}`;

async function revisionOf(caseId: string) {
  return (await runtime.runPromise(caseRecord(caseId)))?.row.revision ?? 0;
}

async function act(caseKey: string, caseId: string, by: unknown, action: string, fields: Readonly<Record<string, unknown>> = {}): Promise<Outcome> {
  const prev = clock.now();
  if (action === "assign-triager") clock.set(base() + 100_000_000 + ++memberTick);
  try {
    const done = performed(actorOf(by), caseId, { action, expectedRevision: await revisionOf(caseId), idempotencyKey: key(), ...fields });
    return await outcome(Effect.map(done, (result) => {
      if (result.kind === "triage") starters.set(caseKey, result.starter);
    }));
  } finally {
    if (action === "assign-triager") clock.set(prev);
  }
}

async function priorAttempts(caseId: string, appealRevision: number) {
  const [found] = (await db.prepare("SELECT COUNT(*) AS attempts FROM security_appeal_triages WHERE case_id=? AND appeal_revision<?").bind(caseId, appealRevision).all()).results;
  return Number(found?.attempts ?? 0);
}

const severityText = { Critical: "critical", High: "high", Medium: "medium", Low: "low", Informational: "informational", SeverityUnresolved: "unresolved", SeverityUnset: "unresolved" } as const;
const lossText = { VerifiedPotential: "verified-potential", VerifiedActual: "verified-actual", NotVerified: "not-verified", LossUnresolved: "unresolved", LossUnset: "unresolved" } as const;
const findingText = { Confirmed: "confirmed", Duplicate: "duplicate", OutOfScope: "out-of-scope", Rejected: "rejected" } as const;


function batched(statements: ReadonlyArray<Statement>) {
  return Effect.gen(function* () {
    const found = yield* D1;
    return yield* found.batch(statements);
  });
}

function existingAward(event: Receive): Award {
  if (!event.terms.paidTerms) return "NotApplicable";
  return event.history === "ImportedReservation" ? "Reserved" : event.history === "ImportedCapacityWait" ? "CapacityExhausted" : "Pending";
}

function historicalAllowed(event: Receive) {
  return event.history === "NewReceipt" || (event.terms.paidTerms && event.terms.fundingPolicy === "Prefunded"
    && (event.history === "ImportedCapacityWait" || allowedAmount(event.terms, minor(event.gross))));
}

async function existing(caseId: string, projectId: string, event: Receive, receivedAt: string): Promise<Outcome> {
  if (!historicalAllowed(event)) return "refused";
  const terms = frozenOf(event.terms);
  const award = existingAward(event);
  const reporter = { githubId: githubId(1), login: `member-${githubId(1)}` };
  const statements = [
    caseInsert({ id: caseId, projectId, repository, advisory: null, reporter, ownerGithubId: null, at: receivedAt,
      verified: { receivedAt, verifiedBy: event.source === "GithubVerified" ? "github" : "migration", policyRevision: event.terms.revision, terms, award, source: "github-verified" } }),
    ...(award === "Reserved"
      ? [sql`INSERT INTO security_award_reservations (case_id, project_id, root_cause_key, policy_revision, gross_minor, currency, reserved_at) VALUES (${caseId}, ${projectId}, ${`legacy-${caseId.replaceAll("_", "-")}`}, ${event.terms.revision}, ${minor(event.gross)}, ${event.terms.asset}, ${receivedAt})`]
      : []),
  ];
  await runtime.runPromise(batched(statements));
  return "accepted";
}

async function receive(caseKey: string, event: Receive): Promise<Outcome> {
  const caseId = `sc_cases_g${generation}_${caseKey}`;
  const submissionId = `ss_cases_g${generation}_${caseKey}`;
  const receivedAt = new Date(base() + Math.max(event.terms.receivedAt, 1)).toISOString();
  const digest = "b".repeat(64);
  const stored = { ...event, terms: storedTerms(event.terms) };
  const projectId = await seeded(stored.terms);
  const prepared = slopReceipt({
    caseId, submissionId, projectId, repository, reporter: { githubId: githubId(1), login: `member-${githubId(1)}` }, idempotencyKey: key(), marker: "d".repeat(32), receivedAt,
    policyRevision: stored.terms.revision, terms: frozenOf(stored.terms), receiptTerms: stored.terms,
    report: { key: `security-reports/${submissionId}/1-${digest}.json`, digest, bytes: 64 }, ownerGithubId: null, unbanned: sql`1`,
  });
  const fresh = event.source === "SlopReceived" && event.history === "NewReceipt";
  const result = fresh
    ? await outcome(Effect.flatMap(prepared, batched))
    : await outcome(prepared).then((valid) => valid === "accepted" ? existing(caseId, projectId, stored, receivedAt) : valid);
  if (result === "accepted") cases.set(caseKey, caseId);
  return result;
}

function githubUser(actor: number) {
  const id = githubId(actor);
  if (!githubUsers.has(id)) github.world.addUser({ id: Number(id), login: `member-${id}` });
  githubUsers.add(id);
  return `member-${id}`;
}

async function claim(caseKey: string, by: unknown): Promise<Outcome> {
  if (Number(by ?? 0) !== 1) return "refused";
  const projectId = await seeded(undefined, `${projectOf()}-claim-${caseKey}`);
  const claimRepo = claimRepository(projectId);
  github.world.addRepo({ id: 3000 + generation * 10 + (caseKey === "first" ? 1 : 2), owner: "slop-test", name: projectId });
  const advisory = github.world.addAdvisory(claimRepo, { author: githubUser(1), summary: "Conformance claimed advisory", description: "A conformance advisory that GitHub lists for the claimant." }).ghsaId;
  claimAdvisories.set(caseKey, { repository: claimRepo, ghsa: advisory });
  const result = await outcome(claimed(actorOf(by), { mode: "claim", projectId, advisory, idempotencyKey: key() }));
  const [found] = (await db.prepare("SELECT id FROM security_cases WHERE project_id=? AND advisory_ghsa=? AND reporter_github_id=?").bind(projectId, advisory, githubId(1)).all()).results;
  if (result === "accepted" && typeof found?.id === "string") cases.set(caseKey, found.id);
  return result;
}

async function record(caseKey: string, event: Extract<Event, { type: "recordAttested" }>, by: unknown): Promise<Outcome> {
  terms = storedTerms(event.terms);
  const projectId = await seeded(terms);
  clock.set(Math.max(clock.now(), base() + event.terms.receivedAt + 1));
  const advisory = `GHSA-${"2345"}-${String(generation % 10).replace(/[01]/u, "2").repeat(4)}-${caseKey === "first" ? "rvwx" : "hjmp"}`;
  const result = await outcome(recorded(actorOf(by), {
    mode: "record", projectId, advisory, idempotencyKey: key(), reporterGithubId: githubId(1), reporterGithubLogin: `member-${githubId(1)}`,
    receivedAt: new Date(base() + event.terms.receivedAt).toISOString(), confirmation: event.confirmed,
  }));
  const [found] = (await db.prepare("SELECT id FROM security_cases WHERE project_id=? AND advisory_ghsa=? AND reporter_github_id=?").bind(projectId, advisory, githubId(1)).all()).results;
  if (result === "accepted" && typeof found?.id === "string") cases.set(caseKey, found.id);
  await Promise.allSettled(pending.splice(0));
  return result;
}

async function settle(caseKey: string, caseId: string, event: Extract<Event, { type: "settleClaim" }>, by: unknown): Promise<Outcome> {
  const listed = claimAdvisories.get(caseKey);
  if (Number(by ?? 0) !== -1 || listed === undefined) return "refused";
  const advisories = github.world.repo(listed.repository).advisories;
  const index = advisories.findIndex((advisory) => advisory.ghsaId === listed.ghsa);
  if (!event.listed && index >= 0) advisories.splice(index, 1);
  if (event.listed && index >= 0) {
    terms = storedTerms(event.terms);
    const projectId = (await db.prepare("SELECT project_id FROM security_cases WHERE id=?").bind(caseId).all()).results[0]?.project_id;
    if (typeof projectId === "string") await seeded(terms, projectId);
    const createdAt = base() + Math.max(event.terms.receivedAt, 1);
    clock.set(Math.max(clock.now(), createdAt + 1));
    (advisories[index] as { createdAt: string }).createdAt = new Date(createdAt).toISOString();
  }
  const before = await revisionOf(caseId);
  const result = await act(caseKey, caseId, 1, "check-receipt");
  await Promise.allSettled(pending.splice(0));
  return result === "accepted" && await revisionOf(caseId) > before ? "accepted" : "refused";
}

async function ensureIntake(caseId: string): Promise<string | undefined> {
  const [link] = (await db.prepare("SELECT submission_id FROM security_submission_intake WHERE case_id=?").bind(caseId).all()).results;
  if (typeof link?.submission_id === "string") return link.submission_id;
  const record = await runtime.runPromise(caseRecord(caseId));
  if (record === undefined || record.row.submission_state !== "verified") return undefined;
  const submissionId = `ss_cases_g${generation}_${++idempotency}`;
  const at = record.row.received_at ?? new Date(clock.now()).toISOString();
  const digest = "b".repeat(64);
  const marker = String(idempotency).padStart(32, "a");
  await db.batch([
    db.prepare("INSERT INTO security_submissions(id,project_id,repository,reporter_github_id,reporter_github_login,idempotency_key,marker,origin,state,attempt,case_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'slop','draft',0,?,1,?,?)")
      .bind(submissionId, record.row.project_id, record.row.advisory_repository, record.row.reporter_github_id, record.row.reporter_github_login, key(), marker, caseId, at, at),
    db.prepare("INSERT INTO security_submission_intake(submission_id,case_id,received_at,report_version,screening_state,revision) VALUES(?,?,?,1,'queued',1)")
      .bind(submissionId, caseId, at),
    db.prepare("INSERT INTO security_intake_reports(submission_id,version,object_key,content_sha256,byte_count,created_at) VALUES(?,1,?,?,64,?)")
      .bind(submissionId, `security-reports/${submissionId}/1-${digest}.json`, digest, at),
  ]);
  return submissionId;
}

async function ensureEarlier(projectId: string): Promise<string> {
  if (earlierId !== undefined) return earlierId;
  const caseId = `sc_cases_g${generation}_earlier`;
  const submissionId = `ss_cases_g${generation}_earlier`;
  const at = new Date(base() + 1).toISOString();
  const digest = "e".repeat(64);
  await runtime.runPromise(Effect.flatMap(slopReceipt({
    caseId, submissionId, projectId, repository, reporter: { githubId: githubId(9), login: `member-${githubId(9)}` }, idempotencyKey: key(), marker: "e".repeat(32), receivedAt: at,
    policyRevision: 0, terms: undefined, receiptTerms: { revision: 0, publishedAt: 0, receivedAt: base() + 1, paidTerms: false, scoped: false, fundingPolicy: "AfterApproval", eligibility: "InScopeSecurity", offeredGross: [0], split: "StandardSplit", asset: "", excludedFindings: [] },
    report: { key: `security-reports/${submissionId}/1-${digest}.json`, digest, bytes: 64 }, ownerGithubId: null, unbanned: sql`1`,
  }), batched));
  earlierId = caseId;
  return caseId;
}

async function revise(caseId: string, by: unknown, version: number): Promise<Outcome> {
  if (Number(by ?? 0) !== 1) return "refused";
  const id = await ensureIntake(caseId);
  if (id === undefined) return "refused";
  const actorGithubId = githubId(1);
  const digest = version.toString(16).padStart(64, "c");
  await db.prepare("UPDATE security_submission_intake SET screening_state='needs-information', revision=revision+1 WHERE submission_id=? AND screening_state='queued'").bind(id).run();
  return outcome(Effect.gen(function* () {
    const row = yield* submission(id);
    const record = yield* caseStanding(caseId);
    const [stored] = (yield* Effect.promise(() => db.prepare("SELECT revision, report_version FROM security_submission_intake WHERE submission_id=?").bind(id).all())).results;
    if (row === undefined || record === undefined || stored === undefined) return yield* Effect.fail(new Refused({ status: 404, code: "not_found", message: "not found" }));
    if (version !== Number(stored.report_version) + 1) return yield* Effect.fail(new Refused({ status: 409, code: "report_not_editable", message: "not editable" }));
    const current = caseOf(record, Number(stored.report_version));
    const evidence = revisionEvidence(row, current, actorGithubId, { object: true, admitted: true });
    const at = new Date(clock.now()).toISOString();
    const change = { record, actorGithubId, key: `security-reports/${id}/${version}-${digest}.json`, digest, bytes: 64, eventKey: `revise-${caseId}-${version}`, at };
    yield* replaced(id, { seenRevision: Number(stored.revision), by: githubNumber(actorGithubId), evidence, change });
  }));
}

async function send(caseKey: string, event: Event, by: unknown): Promise<Outcome> {
  activeKey = caseKey;
  const currentSnapshot = snapshotOf(caseKey);
  if (event.type === "observeAuthority") {
    if (event.snapshot.epoch <= currentSnapshot.epoch) return "refused";
    snapshots.set(caseKey, event.snapshot);
    const id = cases.get(caseKey);
    if (id !== undefined) {
      const revoker = githubId(Number(by ?? 0) > 0 ? Number(by) : 1);
      await db.prepare("UPDATE security_case_members SET revoked_at=?, revoked_by_github_id=? WHERE case_id=? AND revoked_at IS NULL")
        .bind(new Date(clock.now()).toISOString(), revoker, id).run();
    }
    return "accepted";
  }
  if ("checkedEpoch" in event && event.checkedEpoch !== currentSnapshot.epoch) return "refused";
  if (event.type === "receive") return cases.has(caseKey) ? "refused" : receive(caseKey, event);
  if (event.type === "claim") return cases.has(caseKey) ? "refused" : claim(caseKey, by);
  if (event.type === "recordAttested") return cases.has(caseKey) ? "refused" : record(caseKey, event, by);
  const caseId = cases.get(caseKey);
  if (caseId === undefined) return "refused";
  switch (event.type) {
    case "verifyLink": {
      terms = storedTerms(event.terms);
      const projectId = (await db.prepare("SELECT project_id FROM security_cases WHERE id=?").bind(caseId).all()).results[0]?.project_id;
      await seeded(terms, typeof projectId === "string" ? projectId : projectOf());
      clock.set(Math.max(clock.now(), base() + event.terms.receivedAt));
      return act(caseKey, caseId, by, "verify-link", { receivedAt: new Date(base() + event.terms.receivedAt).toISOString(), confirmation: true });
    }
    case "rejectLink": return act(caseKey, caseId, by, "reject-link", { reason: "The advisory names another account." });
    case "assignTriager": return act(caseKey, caseId, by, "assign-triager", { githubId: githubId(event.actor), githubLogin: githubUser(event.actor) });
    case "revokeTriager": return act(caseKey, caseId, by, "revoke-triager", { githubId: githubId(event.actor) });
    case "requestInformation": return act(caseKey, caseId, by, "request-information", { reason: "Show the affected amount." });
    case "reviseReport": return revise(caseId, by, event.version);
    case "settleClaim": return settle(caseKey, caseId, event, by);
    case "decide": {
      const decision = event.decision;
      if (!(decision.finding in findingText)) return "refused";
      const recordProjectId = (await runtime.runPromise(caseRecord(caseId)))?.row.project_id ?? projectOf();
      const other = cases.get(caseKey === "first" ? "second" : "first");
      const otherProject = other === undefined ? undefined : (await runtime.runPromise(caseRecord(other)))?.row.project_id;
      const original = decision.duplicateOf > 0
        ? (other !== undefined && otherProject === recordProjectId ? other : await ensureEarlier(recordProjectId))
        : undefined;
      return act(caseKey, caseId, by, "decide", {
        outcome: findingText[decision.finding as keyof typeof findingText], severity: severityText[decision.severity], loss: lossText[decision.loss], inScope: decision.inScope,
        reason: "Conformance decision.", relatedParty: decision.declareRelated,
        ...(decision.rootCause > 0 ? { rootCauseKey: `root-cause-g${generation}-${caseKey}` } : {}),
        ...(decision.duplicateOf > 0 && original !== undefined ? { duplicateOf: original } : {}),
      });
    }
    case "declineAward": return act(caseKey, caseId, by, "award", { decision: "none", reason: "No award under these terms." });
    case "approveReservedAward":
    case "decideAward": {
      if (event.type === "decideAward") clearance = event.clearance;
      return act(caseKey, caseId, by, "award", { decision: "amount", reason: "Conformance award.", grossMinor: minor(event.amount), paymentDeadline: new Date(base() + span).toISOString(), confirmation: true });
    }
    case "reviewRelated": {
      clearance = event.clearance;
      return act(caseKey, caseId, by, "decide-related-party", { outcome: event.approve ? "approve" : "refuse", reason: "Independent review." });
    }
    case "appeal": return act(caseKey, caseId, by, "appeal", { reason: "The decision overlooks the attached evidence." });
    case "decideAppeal": return act(caseKey, caseId, by, "decide-appeal", { outcome: event.uphold ? "uphold" : "return", reason: "Independent appeal decision." });
    case "startTriage": {
      clock.set(base() + event.nowMs);
      const result = await outcome(triageStarted(caseId, starters.get(caseKey) ?? { kind: "automatic" }));
      if (result === "accepted") starters.delete(caseKey);
      return result;
    }
    case "finishTriage": {
      const drafted = event.result.tag === "Drafted" ? { proposedOutcome: event.result.returnCase ? "return" : "uphold", rationale: "Conformance draft.", confidence: event.result.confidencePercent / 100 } : undefined;
      const attempt = event.attempt - await priorAttempts(caseId, event.appealRevision);
      return outcome(Effect.flatMap(triageFinished({ caseId, appealRevision: event.appealRevision, attempt }, event.result, drafted), (finished) => finished ? Effect.void : Effect.fail(new Refused({ status: 409, code: "late_triage", message: "late" }))));
    }
    case "retryTriage": {
      clock.set(base() + event.nowMs);
      if ((await runtime.runPromise(caseRecord(caseId)))?.model.triage.state === "TriageQueued") return "refused";
      return act(caseKey, caseId, by, "triage-appeal");
    }
  }
}

function shape(state: PrivateCase) {
  return {
    submission: state.submission,
    receipt: state.receipt,
    award: state.award,
    appeal: state.appeal,
    related: state.related,
    relatedReview: state.relatedReview,
    triage: state.triage.state,
    appeals: state.appealHistory.map((entry) => entry.resolution),
  };
}

async function observed(caseKey: string) {
  const caseId = cases.get(caseKey);
  const record = caseId === undefined ? undefined : await runtime.runPromise(caseRecord(caseId));
  const model = record?.model;
  if (model === undefined) return shape({ ...emptyCase });
  const view = shape(model);
  return starters.get(caseKey)?.kind === "moderator" ? { ...view, triage: "TriageQueued" as const } : view;
}

const emptyCase = {
  reporter: 1, submission: "NotReceived", source: "NoSource", revision: 0, reportVersion: 0, authority: noAuthority, triagers: [], revokedTriagers: [], memberEvents: 0,
  receipt: "Received", severity: "SeverityUnset", loss: "LossUnset", inScope: false, rootCause: 0, duplicateOf: 0, award: "NotApplicable", grossChosen: [0], commitment: "NoCommitment",
  payment: "PaymentNotApplicable", related: "NotAssessed", relatedReview: "ReviewNotApplicable", deciders: [], appeal: "NoAppeal", appealFrom: "Received", appealHistory: [],
  triage: { state: "NoTriage", appealRevision: 0, attempt: 0, startedAt: 0, escalated: false, belowFloor: false, returnDraft: false },
} as unknown as PrivateCase;

export const driver: Driver<ReturnType<typeof shape>> & AsyncDisposable = {
  reset: () => {
    generation += 1;
    activeKey = "first";
    snapshots.clear();
    terms = undefined;
    storedRevisions.clear();
    claimAdvisories.clear();
    cases.clear();
    starters.clear();
    earlierId = undefined;
    clock.set(base());
  },
  dispatch: (caseKey, event, by) => send(caseKey, event, by),
  observe: (caseKey) => observed(caseKey),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options<ReturnType<typeof shape>> = { view: shape, keys: ["first", "second"], walks: 3, steps: 10 };
