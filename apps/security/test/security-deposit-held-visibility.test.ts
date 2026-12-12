// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"
import { assert, afterAll, beforeAll, describe, it } from "vitest";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";
import type { D1Database, R2Bucket } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1, sql } from "@repo/platform/d1";
import { Caller, outbound } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { type StartedWorker, database, migrate, startWorker, storage } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Authority, type ProjectView, Registry, Restrictions } from "@repo/ports/backend";
import { Notices } from "@repo/ports/operations";
import { ReportDeposits } from "@repo/ports/security";
import { privateRoute } from "../src/analysis/route.vibe";
import { ReportDepositsLive, markPaid } from "../src/deposit/port.vibe";
import { reportDepositSettings } from "../src/deposit/settings.vibe";
import { intakeSettings } from "../src/intake/availability.vibe";
import { submissionReadRoutes } from "../src/intake/list.vibe";
import { operatorQueueRoutes, securityQueueAccess } from "../src/operator/queue.vibe";
import { reportBucket } from "../src/privacy/reads.vibe";
import { reportingProgramsLive } from "../src/receipt/program.vibe";
import { routineSettings } from "../src/routine/routes.vibe";
import { routineOwnerRanking } from "../src/routine/store.vibe";

const projectId = "deposit-visibility-fixture";
const maintainerId = "701";
const reporterId = "53301";
const operatorToken = "operator-queue-visibility-test-token-0123456789";

const projectView: ProjectView = {
  projectId,
  revision: 1,
  manifestSha256: "a".repeat(64),
  rowStatus: "Active",
  manifestStatus: "Active",
  listingTier: "Community",
  retirement: "NotRetired",
  stewardGithubId: "900",
  stewardAccount: "UserSteward",
  listing: { fromApplication: false },
  repositories: [{ id: "1001", nodeId: "R_vis", fullName: "slop-test/visibility", integrationBranch: "main", aliases: [] }],
  closureConsent: false,
};

const manifest = JSON.stringify({
  id: projectId,
  status: "active",
  repositories: [{ id: "slop-test/visibility" }],
  securityBounty: {
    status: "open",
    eligibility: "in-scope-security",
    fundingPolicy: "after-approval",
    amount: { grossMinor: "1000000", currency: "USDC", decimals: 6, network: "base" },
    capacity: { awards: 3, closesAt: null, exhaustionRule: "close" },
    approvers: {
      technical: [{ githubId: maintainerId, githubLogin: "maintainer" }],
      financial: [{ githubId: "702", githubLogin: "finance" }],
      dispute: [],
    },
    intake: { kind: "github-private-vulnerability-reporting", repository: "slop-test/visibility" },
    sponsor: { githubId: null, name: "Slop" },
  },
});

describe("deposit-held report visibility and counts", () => {
  let mf: StartedWorker;
  let db: D1Database;
  let reports: R2Bucket;
  let handler: (request: Request) => Promise<Response>;
  let disposeHandler: () => Promise<void>;
  let runEffect: <A, E>(eff: Effect.Effect<A, E, unknown>) => Promise<A>;
  const clock = settableClock(Date.parse("2026-12-01T12:00:00.000Z"));

  beforeAll(async () => {
    mf = startWorker({ d1: { SLOP_DB: "deposit-visibility" }, r2: ["SECURITY_REPORTS"] });
    const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
    db = await database(mf, "SLOP_DB");
    reports = await storage(mf, "SECURITY_REPORTS");

    const at = new Date(clock.now() - 86_400_000).toISOString();
    await db.batch([
      db.prepare("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,?,?,?,?,?)")
        .bind(projectId, 1, manifest, "a".repeat(64), "Fixture", at),
      db.prepare("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
        .bind(projectId, "active", 1, manifest, "a".repeat(64), at, at),
    ]);

    const ports = Layer.mergeAll(
      d1(db),
      webCrypto,
      clock.layer,
      reportBucket(reports),
      rolesFrom({ ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "" }),
      outbound,
      intakeSettings({ mode: "on", automatic: true }),
      reportDepositSettings("live"),
      routineSettings("live"),
      securityQueueAccess(operatorToken),
      Layer.succeed(Registry, {
        project: (id) => Effect.succeed(id === projectId ? projectView : undefined),
        byRepository: () => Effect.succeed(undefined),
        byPath: () => Effect.succeed(undefined),
        active: () => Effect.succeed([projectView]),
        pausedProjects: () => Effect.succeed([]),
        appendVaultRegistration: () => Effect.die(new Error("unused")),
        fence: () => Effect.succeed(sql`1`),
      } satisfies Registry.Shape),
      Layer.succeed(Authority, {
        repository: (read) => Effect.succeed({ ...read, permission: "PermissionDenied" as const, installation: "Installed" as const }),
      } satisfies Authority.Shape),
      Layer.succeed(Restrictions, {
        account: () => Effect.succeed({ banned: false }),
        project: () => Effect.succeed({ restricted: false }),
        fence: () => Effect.succeed(sql`SELECT 1`),
        unbanned: () => Effect.succeed(sql`1`),
      } satisfies Restrictions.Shape),
      Layer.succeed(Notices, {
        statements: () => Effect.succeed([]),
        fanout: () => Effect.succeed([]),
        payoutRecipient: (project) => Effect.succeed(project.stewardGithubId),
      } satisfies Notices.Shape),
      Layer.succeed(Caller, {
        current: () => Effect.gen(function* () {
          const req = yield* HttpServerRequest.HttpServerRequest;
          const githubId = req.headers["x-test-actor"] ?? "";
          return { actorId: `actor-${githubId}`, githubId, login: `user-${githubId}` };
        }),
      } satisfies Caller.Shape),
    );
    const services = Layer.provideMerge(
      Layer.mergeAll(reportingProgramsLive, privateRoute({ apiKey: undefined }), ReportDepositsLive),
      ports,
    );
    const routes = Layer.mergeAll(submissionReadRoutes, operatorQueueRoutes) as Layer.Layer<never, never, HttpRouter.HttpRouter>;
    const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
    handler = (request) => web.handler(request);
    disposeHandler = () => web.dispose();
    runEffect = <A, E>(eff: Effect.Effect<A, E, unknown>) =>
      Effect.runPromise(Effect.provide(eff as Effect.Effect<A, E, never>, services as unknown as Layer.Layer<never>));
  }, 30_000);

  afterAll(async () => {
    await disposeHandler?.();
    await mf?.dispose();
  });

  async function seedHeldReport(caseId: string, submissionId: string, itemHex: string, at: string) {
    await db.batch([
      db.prepare("INSERT INTO security_cases(id,project_id,advisory_repository,reporter_github_id,reporter_github_login,submission_state,received_at,received_at_source,verified_at,verified_by_github_id,policy_revision,receipt_state,remediation_state,award_state,payment_state,disclosure_state,recognition,appeal_state,related_party,related_party_review,revision,created_at,updated_at) VALUES(?,?,?,?,'reporter','verified',?,'slop-received',?,'slop',1,'received','not-started','pending','not-applicable','embargoed','private','none','not-assessed','not-applicable',1,?,?)")
        .bind(caseId, projectId, "slop-test/visibility", reporterId, at, at, at, at),
      db.prepare("INSERT INTO security_submissions(id,project_id,repository,reporter_github_id,reporter_github_login,origin,idempotency_key,marker,state,case_id,revision,created_at,updated_at) VALUES(?,?,?,?,'reporter','slop',?,?,'draft',?,1,?,?)")
        .bind(submissionId, projectId, "slop-test/visibility", reporterId, `key-${submissionId}`.padEnd(20, "0"), itemHex.slice(2, 34), caseId, at, at),
      db.prepare("INSERT INTO security_submission_intake(submission_id,case_id,received_at,report_version,screening_state,revision) VALUES(?,?,?,1,'queued',1)")
        .bind(submissionId, caseId, at),
      db.prepare("INSERT INTO security_report_deposits(case_id,project_id,item,mode,slop_amount,slop_per_usd,asked_at) VALUES(?,?,?,'asked','1975000000000000000000','395',?)")
        .bind(caseId, projectId, itemHex, at),
    ]);
  }

  async function listedSubmissionIds(actorId: string): Promise<ReadonlyArray<string>> {
    const res = await handler(new Request("https://slop.test/api/v1/security-submissions", { headers: { "x-test-actor": actorId } }));
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { readonly submissions: ReadonlyArray<{ readonly id: string }> };
    return body.submissions.map((entry) => entry.id);
  }

  async function queueTotals(): Promise<{ readonly received: number; readonly projects: number }> {
    const res = await handler(new Request("https://slop.test/api/v1/operator/security-queue", { headers: { authorization: `Bearer ${operatorToken}` } }));
    assert.strictEqual(res.status, 200);
    const body = await res.json() as { readonly totals: { readonly received: number; readonly projects: number } };
    return body.totals;
  }

  it("excludes an unpaid deposit-held report from operator queue totals until paid", async () => {
    const at = new Date(clock.now()).toISOString();
    const caseId = "sc_deposit_totals_01";
    const submissionId = "ss_deposit_totals_01";
    await seedHeldReport(caseId, submissionId, `0x${"a".repeat(64)}`, at);

    const whileHeld = await queueTotals();
    assert.deepStrictEqual(whileHeld, { received: 0, projects: 0 });

    const payStmt = markPaid({ network: "robinhood-mainnet", depositId: 501 }, caseId, at);
    await db.prepare(payStmt.text).bind(...payStmt.params).run();

    const afterPaid = await queueTotals();
    assert.deepStrictEqual(afterPaid, { received: 1, projects: 1 });
  });

  it("hides a routine-acknowledged report from owner ranking and submission listings when a reorg unpays its deposit", async () => {
    const at = new Date(clock.now() + 1000).toISOString();
    const caseId = "sc_deposit_reorg_01";
    const submissionId = "ss_deposit_reorg_01";
    const itemHex = `0x${"b".repeat(64)}`;
    await seedHeldReport(caseId, submissionId, itemHex, at);

    const payStmt = markPaid({ network: "robinhood-mainnet", depositId: 502 }, caseId, at);
    await db.batch([
      db.prepare(payStmt.text).bind(...payStmt.params),
      db.prepare("INSERT INTO submission_fee_deposits(network,deposit_id,item,payer,token,amount,kept_to,tx_hash,block_number,block_time,state) VALUES('robinhood-mainnet',502,?,'0x0000000000000000000000000000000000000001','0x0000000000000000000000000000000000000002','1','0x0000000000000000000000000000000000000003',?,100,?,'open')")
        .bind(itemHex, `0x${"c".repeat(64)}`, at),
      db.prepare("INSERT INTO security_routine_runs(mode,source,started_at,finished_at,examined,recorded) VALUES('live','admin',?,?,1,1)")
        .bind(at, at),
      db.prepare("UPDATE security_cases SET receipt_state='triaging', revision=2, updated_at=? WHERE id=?")
        .bind(at, caseId),
      db.prepare("INSERT INTO security_routine_decisions(run_id,case_id,case_revision,report_version,mode,attempt,outcome,basis,hold_reason,plausible_severity,proof_present,calls,model_calls,applied,applied_case_revision,decided_at) VALUES((SELECT MAX(id) FROM security_routine_runs),?,1,1,'live',1,'acknowledged','hold','loss-plausible','critical',1,'[]',0,1,2,?)")
        .bind(caseId, at),
    ]);

    const rankedBefore = await runEffect(routineOwnerRanking([projectId]));
    const listedBefore = await listedSubmissionIds(maintainerId);
    assert.strictEqual(rankedBefore.includes(caseId), true);
    assert.strictEqual(listedBefore.includes(submissionId), true);

    const unpayStmt = await runEffect(Effect.flatMap(ReportDeposits, (dep) => dep.unpayWhereGone({ kind: "Reorganised", network: "robinhood-mainnet", throughBlock: 100 })));
    await db.prepare(unpayStmt.text).bind(...unpayStmt.params).run();

    const rankedDuringHold = await runEffect(routineOwnerRanking([projectId]));
    const listedDuringHold = await listedSubmissionIds(maintainerId);
    const reporterDuringHold = await listedSubmissionIds(reporterId);
    assert.strictEqual(rankedDuringHold.includes(caseId), false);
    assert.strictEqual(listedDuringHold.includes(submissionId), false);
    assert.strictEqual(reporterDuringHold.includes(submissionId), true);

    const repayStmt = markPaid({ network: "robinhood-mainnet", depositId: 503 }, caseId, at);
    await db.prepare(repayStmt.text).bind(...repayStmt.params).run();

    const rankedAfterRepay = await runEffect(routineOwnerRanking([projectId]));
    const listedAfterRepay = await listedSubmissionIds(maintainerId);
    assert.strictEqual(rankedAfterRepay.includes(caseId), true);
    assert.strictEqual(listedAfterRepay.includes(submissionId), true);
  });
});
