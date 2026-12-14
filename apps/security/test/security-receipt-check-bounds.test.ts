// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"; spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"; spec/security/cases.md, "The queue job imports GitHub reports of active security programs only, five programs a run"
import { Effect, Layer, Redacted } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { D1Database, Fetcher } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { githubApp } from "@repo/platform/github/app";
import { type Actor, outboundVia } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { type Handler, type StartedWorker, database, migrate, startWorker } from "@repo/platform/testing";
import { type SettableClock, settableClock } from "@repo/platform/testing/clock";
import { type GitHubFake, githubFake } from "@repo/platform/testing/github";
import { migrationsDir } from "@repo/platform/testing/paths";
import { noticePorts } from "@repo/operations/live";
import { importGithubReports, reconcileProgram } from "../src/cases/receiptCheck.vibe";
import { reportDepositSettings } from "../src/deposit/settings.vibe";
import { markerLine } from "../src/forwarding/advisories.vibe";
import { type ReportingProgram, ReportingPrograms, reportingProgramsLive } from "../src/receipt/program.vibe";

const projectId = "intake-fixture";
const repository = "slop-test/intake";
const maintainer = "701";
const maintainerActor: Actor = { actorId: `actor-${maintainer}`, githubId: maintainer, login: "maintainer" };
const program: ReportingProgram = {
  repository,
  approvers: { technical: [maintainer], financial: ["702"], dispute: [], sponsor: [] },
  status: "open",
  closesAt: undefined,
  acknowledgeHours: 0,
};

function makeManifest(project: string) {
  return JSON.stringify({
    id: project,
    status: "active",
    repositories: [{ id: repository }],
    securityBounty: {
      status: "open",
      amount: { grossMinor: "1000000", currency: "USDC", decimals: 6, network: "base" },
      capacity: { awards: 3, closesAt: null, exhaustionRule: "close" },
      approvers: {
        technical: [{ githubId: maintainer, githubLogin: "maintainer" }],
        financial: [{ githubId: "702", githubLogin: "finance" }],
        dispute: [],
      },
      intake: { kind: "github-private-vulnerability-reporting", repository },
      sponsor: { githubId: null, name: "Slop" },
    },
  });
}

async function queryRows(db: D1Database, query: string, ...params: unknown[]): Promise<ReadonlyArray<Record<string, unknown>>> {
  const result = await db.prepare(query).bind(...params).all<Record<string, unknown>>();
  return result.results;
}

function makeLayer(db: D1Database, github: GitHubFake, clock: SettableClock, programsLayer?: Layer.Layer<ReportingPrograms>) {
  const viaGithub: Fetcher = {
    fetch: (sent) => {
      const outbound = sent as unknown as Parameters<Handler>[0];
      return Promise.resolve(github.handler(outbound)) as unknown as ReturnType<Fetcher["fetch"]>;
    },
  };
  const http = outboundVia(viaGithub);
  const app = Layer.provide(
    githubApp({ appId: github.app.id, privateKey: Redacted.make(github.app.privateKeyPem), authority: github.authority }),
    Layer.mergeAll(http, webCrypto, clock.layer),
  );
  const base = Layer.mergeAll(
    d1(db),
    webCrypto,
    clock.layer,
    rolesFrom({ ADMIN_GITHUB_IDS: "801", PROJECT_MODERATOR_GITHUB_IDS: "801" }),
    reportDepositSettings("off"),
    http,
  );
  const reporting = programsLayer ?? reportingProgramsLive;
  return Layer.provideMerge(Layer.mergeAll(reporting, app, noticePorts), base);
}

async function seedClaim(db: D1Database, input: { readonly id: string; readonly projectId?: string; readonly ghsa: string; readonly reporterId: string; readonly held: boolean }) {
  const at = "2026-12-10T00:00:00.000Z";
  const targetProject = input.projectId ?? projectId;
  await db.batch([
    db.prepare(
      "INSERT INTO security_cases (id, project_id, advisory_repository, advisory_ghsa, reporter_github_id, reporter_github_login, submission_state, receipt_state, remediation_state, award_state, payment_state, disclosure_state, recognition, appeal_state, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'claimed', 'received', 'not-started', 'not-applicable', 'not-applicable', 'embargoed', 'private', 'none', 1, ?, ?)",
    ).bind(input.id, targetProject, repository, input.ghsa, input.reporterId, `member-${input.reporterId}`, at, at),
    ...(input.held
      ? [
          db.prepare(
            "INSERT INTO security_report_deposits (case_id, project_id, item, mode, slop_amount, slop_per_usd, asked_at) VALUES (?, ?, ?, 'asked', '1000000000000000000', '395', ?)",
          ).bind(input.id, targetProject, `0x${input.id.slice(-8).padStart(64, "a")}`, at),
        ]
      : []),
  ]);
}

describe(`receiptCheck bounds (spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"; spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"; spec/security/cases.md, "The queue job imports GitHub reports of active security programs only, five programs a run")`, () => {
  let mf: StartedWorker | undefined;
  let db: D1Database;

  beforeAll(async () => {
    mf = startWorker({
      d1: { SLOP_DB: "slop-receipt-check-bounds" },
    });
    const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
    db = await database(mf, "SLOP_DB");
    const at = "2026-12-01T00:00:00.000Z";
    const projects = [projectId, "prog-a", "prog-b", "prog-c", "prog-d", "prog-e", "prog-f"];
    await db.batch(
      projects.flatMap((id) => [
        db.prepare("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,?,?,?,?,?)")
          .bind(id, 1, makeManifest(id), "a".repeat(64), "seed", at),
        db.prepare("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
          .bind(id, "active", 1, makeManifest(id), "a".repeat(64), at, at),
      ]),
    );
  }, 60_000);

  afterAll(async () => {
    if (mf !== undefined) await mf.dispose();
  });

  it("keeps another reporter's deposit-held claimed cases untouched during maintainer reconcile while still letting the reporter reconcile their own held claim without notifying owners", async () => {
    const clock = settableClock(Date.parse("2026-12-14T12:00:00.000Z"));
    const github = githubFake({ now: () => clock.now() });
    github.world.addOrg({ id: 5000, login: "slop-test" });
    github.world.addRepo({ id: 1001, owner: "slop-test", name: "intake" });
    github.world.addInstallation({ id: 4403, account: "slop-test", repositories: ["intake"], permissions: { repository_advisories: "read" } });
    github.world.addUser({ id: 61001, login: "member-61001" });
    github.world.addUser({ id: 61002, login: "member-61002" });
    github.world.addUser({ id: 61003, login: "member-61003" });

    const listedAdv = github.world.addAdvisory(repository, {
      author: "member-61001",
      summary: "Held claim present on GitHub",
      description: "Repro for held claim.",
    });
    const normalAdv = github.world.addAdvisory(repository, {
      author: "member-61003",
      summary: "Ordinary report without prior claim",
      description: "Repro for ordinary import.",
    });

    const heldMatchedId = "sc_heldmatch0001";
    const heldMissingId = "sc_heldmiss00001";
    await seedClaim(db, { id: heldMatchedId, ghsa: listedAdv.ghsaId, reporterId: "61001", held: true });
    await seedClaim(db, { id: heldMissingId, ghsa: "GHSA-2222-3333-4444", reporterId: "61002", held: true });

    const env = makeLayer(db, github, clock);
    const byMaintainer = await Effect.runPromise(
      Effect.provide(reconcileProgram(projectId, program, maintainerActor, "all"), env),
    );
    expect(byMaintainer.kind).toBe("ok");
    if (byMaintainer.kind === "ok") {
      expect(byMaintainer.received.length).toBe(1);
    }

    const statesAfterMaintainer = await queryRows(
      db,
      "SELECT id, submission_state, revision FROM security_cases WHERE id IN (?, ?) ORDER BY id",
      heldMatchedId,
      heldMissingId,
    );
    expect(statesAfterMaintainer).toEqual([
      { id: heldMatchedId, submission_state: "claimed", revision: 1 },
      { id: heldMissingId, submission_state: "claimed", revision: 1 },
    ]);

    const ordinaryRows = await queryRows(
      db,
      "SELECT submission_state, advisory_ghsa FROM security_cases WHERE advisory_ghsa = ?",
      normalAdv.ghsaId,
    );
    expect(ordinaryRows).toEqual([{ submission_state: "verified", advisory_ghsa: normalAdv.ghsaId }]);

    const reporter1: Actor = { actorId: "actor-61001", githubId: "61001", login: "member-61001" };
    const reporter2: Actor = { actorId: "actor-61002", githubId: "61002", login: "member-61002" };
    await Effect.runPromise(Effect.provide(reconcileProgram(projectId, program, reporter1, "own"), env));
    await Effect.runPromise(Effect.provide(reconcileProgram(projectId, program, reporter2, "own"), env));

    const statesAfterReporters = await queryRows(
      db,
      "SELECT id, submission_state, revision FROM security_cases WHERE id IN (?, ?) ORDER BY id",
      heldMatchedId,
      heldMissingId,
    );
    expect(statesAfterReporters).toEqual([
      { id: heldMatchedId, submission_state: "verified", revision: 2 },
      { id: heldMissingId, submission_state: "link-rejected", revision: 2 },
    ]);

    const ownerNotices = await queryRows(
      db,
      "SELECT event_key, recipient_github_id FROM notifications WHERE recipient_github_id = ? AND (event_key LIKE ? OR event_key LIKE ?)",
      maintainer,
      `security-case:${heldMatchedId}:%`,
      `security-case:${heldMissingId}:%`,
    );
    expect(ownerNotices).toEqual([]);
  });

  it("leaves claimed cases untouched without sending receipt-mismatch when the advisory is already held by a verified case or is a GitHub forward of a saved Slop report", async () => {
    const clock = settableClock(Date.parse("2026-12-14T12:10:00.000Z"));
    const github = githubFake({ now: () => clock.now() });
    github.world.addOrg({ id: 5000, login: "slop-test" });
    github.world.addRepo({ id: 1001, owner: "slop-test", name: "intake" });
    github.world.addInstallation({ id: 4403, account: "slop-test", repositories: ["intake"], permissions: { repository_advisories: "read" } });
    github.world.addUser({ id: 62001, login: "member-62001" });
    github.world.addUser({ id: 62002, login: "member-62002" });

    const marker = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    const forwardedAdv = github.world.addAdvisory(repository, {
      author: "member-62001",
      summary: "Forwarded Slop report",
      description: `Detailed report body.\n\n${markerLine(marker)}`,
    });

    const at = "2026-12-10T01:00:00.000Z";
    const verifiedGhsa = "GHSA-5555-6666-7777";
    await db.batch([
      db.prepare(
        "INSERT INTO security_cases (id, project_id, advisory_repository, advisory_ghsa, reporter_github_id, reporter_github_login, submission_state, received_at, verified_at, verified_by_github_id, receipt_state, remediation_state, award_state, payment_state, disclosure_state, recognition, appeal_state, revision, created_at, updated_at) VALUES (?, ?, ?, ?, '62001', 'member-62001', 'verified', ?, ?, 'github', 'received', 'not-started', 'not-applicable', 'not-applicable', 'embargoed', 'private', 'none', 1, ?, ?)",
      ).bind("sc_alreadyver001", projectId, repository, verifiedGhsa, at, at, at, at),
      db.prepare(
        "INSERT INTO security_cases (id, project_id, advisory_repository, advisory_ghsa, reporter_github_id, reporter_github_login, submission_state, received_at, verified_at, verified_by_github_id, receipt_state, remediation_state, award_state, payment_state, disclosure_state, recognition, appeal_state, revision, created_at, updated_at) VALUES (?, ?, ?, NULL, '62001', 'member-62001', 'verified', ?, ?, 'slop', 'received', 'not-started', 'not-applicable', 'not-applicable', 'embargoed', 'private', 'none', 1, ?, ?)",
      ).bind("sc_sloporig00001", projectId, repository, at, at, at, at),
      db.prepare(
        "INSERT INTO security_submissions (id, project_id, repository, reporter_github_id, reporter_github_login, origin, idempotency_key, marker, state, case_id, revision, created_at, updated_at) VALUES ('ss_sloporig00001', ?, ?, '62001', 'member-62001', 'slop', 'idem-slop-orig-62001', ?, 'draft', 'sc_sloporig00001', 1, ?, ?)",
      ).bind(projectId, repository, marker, at, at),
      db.prepare(
        "INSERT INTO security_submission_intake (submission_id, case_id, received_at, screening_state) VALUES ('ss_sloporig00001', 'sc_sloporig00001', ?, 'queued')",
      ).bind(at),
    ]);

    const claimOfVerifiedId = "sc_claimver00001";
    const claimOfSlopId = "sc_claimslop0001";
    const claimTrulyMissingId = "sc_claimmiss0001";
    await seedClaim(db, { id: claimOfVerifiedId, ghsa: verifiedGhsa, reporterId: "62002", held: false });
    await seedClaim(db, { id: claimOfSlopId, ghsa: forwardedAdv.ghsaId, reporterId: "62002", held: false });
    await seedClaim(db, { id: claimTrulyMissingId, ghsa: "GHSA-8888-9999-cfgh", reporterId: "62002", held: false });

    const env = makeLayer(db, github, clock);
    const res = await Effect.runPromise(
      Effect.provide(reconcileProgram(projectId, program, maintainerActor, "all"), env),
    );
    expect(res.kind).toBe("ok");

    const states = await queryRows(
      db,
      "SELECT id, submission_state, revision FROM security_cases WHERE id IN (?, ?, ?) ORDER BY id",
      claimOfVerifiedId,
      claimOfSlopId,
      claimTrulyMissingId,
    );
    expect(states).toEqual([
      { id: claimTrulyMissingId, submission_state: "link-rejected", revision: 2 },
      { id: claimOfSlopId, submission_state: "claimed", revision: 1 },
      { id: claimOfVerifiedId, submission_state: "claimed", revision: 1 },
    ]);

    const mismatchEvents = await queryRows(
      db,
      "SELECT case_id, kind FROM security_case_events WHERE case_id IN (?, ?) AND kind = 'receipt-mismatch'",
      claimOfVerifiedId,
      claimOfSlopId,
    );
    expect(mismatchEvents).toEqual([]);
  });

  it("does not write a phantom security_case_access_log write entry when settling a claim loses a CAS revision race", async () => {
    const clock = settableClock(Date.parse("2026-12-14T12:20:00.000Z"));
    const github = githubFake({ now: () => clock.now() });
    github.world.addOrg({ id: 5000, login: "slop-test" });
    github.world.addRepo({ id: 1001, owner: "slop-test", name: "intake" });
    github.world.addInstallation({ id: 4403, account: "slop-test", repositories: ["intake"], permissions: { repository_advisories: "read" } });
    github.world.addUser({ id: 63001, login: "member-63001" });

    const adv = github.world.addAdvisory(repository, {
      author: "member-63001",
      summary: "Claim racing against concurrent update",
      description: "Repro for CAS race.",
    });

    const raceProjectId = "prog-c";
    const raceCaseId = "sc_casrace000001";
    await seedClaim(db, { id: raceCaseId, projectId: raceProjectId, ghsa: adv.ghsaId, reporterId: "63001", held: false });

    let raced = false;
    let sawClaimUpdate = false;
    const racingDb: D1Database = {
      prepare: (text) => {
        if (text.includes("UPDATE security_cases SET submission_state = 'verified'")) sawClaimUpdate = true;
        return db.prepare(text);
      },
      batch: async (statements) => {
        if (sawClaimUpdate && !raced) {
          raced = true;
          await db.prepare("UPDATE security_cases SET submission_state = 'link-rejected', revision = revision + 1 WHERE id = ?").bind(raceCaseId).run();
        }
        return db.batch(statements);
      },
      exec: (query) => db.exec(query),
    };

    const reporterActor: Actor = { actorId: "actor-63001", githubId: "63001", login: "member-63001" };
    const env = makeLayer(racingDb, github, clock);
    const res = await Effect.runPromise(
      Effect.provide(reconcileProgram(raceProjectId, program, reporterActor, "own"), env),
    );
    expect(raced).toBe(true);
    expect(res).toEqual({ kind: "ok", received: [] });

    const writeLogs = await queryRows(
      db,
      "SELECT case_id, action FROM security_case_access_log WHERE case_id = ?",
      raceCaseId,
    );
    const phantomEvents = await queryRows(
      db,
      "SELECT case_id, kind FROM security_case_events WHERE case_id = ?",
      raceCaseId,
    );
    expect(writeLogs).toEqual([]);
    expect(phantomEvents).toEqual([]);
  });

  it("never reads GitHub in importGithubReports when reporting.current returns a project without an active securityBounty program", async () => {
    const clock = settableClock(Date.parse("2026-12-14T12:30:00.000Z"));
    const github = githubFake({ now: () => clock.now() });
    github.world.addOrg({ id: 5000, login: "slop-test" });
    github.world.addRepo({ id: 1001, owner: "slop-test", name: "intake" });
    github.world.addInstallation({ id: 4403, account: "slop-test", repositories: ["intake"], permissions: { repository_advisories: "read" } });
    github.world.addUser({ id: 64001, login: "member-64001" });
    const unaskedAdv = github.world.addAdvisory(repository, {
      author: "member-64001",
      summary: "Private report on project that removed securityBounty",
      description: "Must never be imported once securityBounty is absent.",
    });

    const programWithoutBounty: ReportingProgram = {
      repository,
      approvers: undefined,
      status: undefined,
      closesAt: undefined,
      acknowledgeHours: 0,
    };
    const noProgramLayer = Layer.succeed(ReportingPrograms, {
      current: () => Effect.succeed(programWithoutBounty),
      atReceipt: () => Effect.succeed(undefined),
      unbanned: () => Effect.succeed({ text: "1", params: [] }),
    });

    const env = makeLayer(db, github, clock, noProgramLayer);
    const outcome = await Effect.runPromise(Effect.provide(importGithubReports(), env));

    const imported = await queryRows(
      db,
      "SELECT id FROM security_cases WHERE reporter_github_id = '64001' AND advisory_ghsa = ?",
      unaskedAdv.ghsaId,
    );
    expect(outcome.received).toBe(0);
    expect(outcome.unavailable).toBe(5);
    expect(imported).toEqual([]);

    const negativeClock = settableClock(-7_200_000);
    const rotated: string[] = [];
    const rotationLayer = Layer.succeed(ReportingPrograms, {
      current: (id) =>
        Effect.sync(() => {
          rotated.push(id);
          return programWithoutBounty;
        }),
      atReceipt: () => Effect.succeed(undefined),
      unbanned: () => Effect.succeed({ text: "1", params: [] }),
    });
    const rotOutcome = await Effect.runPromise(
      Effect.provide(importGithubReports(), makeLayer(db, github, negativeClock, rotationLayer)),
    );
    expect(rotOutcome.programs).toBe(5);
    expect(rotated.length).toBe(5);
    expect(new Set(rotated).size).toBe(5);
  });
});
