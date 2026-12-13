// spec/security/bounty.md, "A vault reservation needs a fresh finalized snapshot that still covers the award"; spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { Cause, Effect, Exit, Layer } from "effect";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { D1Database } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1, sql } from "@repo/platform/d1";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import type { ApprovedAward, ProgramTerms } from "@repo/ports/security";
import { type CaseContext, DirectRefused } from "@repo/ports/settlement";
import {
  ReservationsUnreadable,
  outstandingReservations,
  readSecurityProgramFunds,
  snapshotMaxAgeMillis,
} from "../src/securityScope/programFunds.vibe";
import { consentEscrow, escrowProgram, prepareEscrow } from "../src/securityScope/settlement.vibe";

const bountyCitation = 'spec/security/bounty.md, "A vault reservation needs a fresh finalized snapshot that still covers the award"';
const programCitation = 'spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"';

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const vault = `0x${"1".repeat(40)}`;
const owner = `0x${"2".repeat(40)}`;
const reporterId = "202";
const payerId = "101";

const nowIso = "2026-06-01T12:00:00.000Z";
const nowMs = Date.parse(nowIso);

function bountyManifest(projectId: string) {
  const deployment = {
    network: "base-mainnet",
    vault,
    programId: null,
    upgradeAuthority: null,
    projectPda: null,
    networkDomain: null,
    asset: usdc,
    owner,
    identityAuthority: `0x${"3".repeat(40)}`,
    feeRecipient: `0x${"4".repeat(40)}`,
    deploymentTransaction: `0x${"7".repeat(64)}`,
    sourceCommit: "a".repeat(40),
    codeSha256: "b".repeat(64),
    bindingDelaySeconds: "0",
    rotationDelaySeconds: null,
    factory: `0x${"5".repeat(40)}`,
    factoryCodeSha256: "c".repeat(64),
    registrar: `0x${"6".repeat(40)}`,
  };
  return JSON.stringify({
    id: projectId,
    status: "active",
    securityBounty: {
      settlement: {
        schemaVersion: "1",
        effectiveCycle: "2026-06",
        chain: "base",
        feeBasisPoints: 2500,
        withdrawalFeeBasisPoints: 200,
        feeMode: "deduct-from-gross",
        deployments: [deployment],
      },
    },
  });
}

const programTerms: ProgramTerms = {
  amount: { currency: "USDC", decimals: 6, network: "base" },
  deployments: [{ network: "base-mainnet", vault, asset: usdc }],
};

describe("security vault snapshot freshness and timestamp canonicality", () => {
  let worker: ReturnType<typeof startWorker>;
  let db: D1Database;

  beforeAll(async () => {
    worker = startWorker({ d1: { SLOP_DB: "security-snapshot-freshness" } });
    const applied = await migrate(worker, "SLOP_DB", migrationsDir);
    const failed = applied.find((file) => file.error !== undefined);
    if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
    db = await database(worker, "SLOP_DB");
  }, 180_000);

  afterAll(async () => {
    await worker.dispose();
  });

  async function seedProject(projectId: string, observedAt: string, freeBalance = "1000000") {
    const manifest = bountyManifest(projectId);
    await db.batch([
      db
        .prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'seed', ?)")
        .bind(projectId, manifest, "a".repeat(64), nowIso),
      db
        .prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)")
        .bind(projectId, manifest, "a".repeat(64), nowIso, nowIso),
      db
        .prepare(
          "INSERT INTO security_vault_snapshots (project_id, network, chain, vault, asset_address, asset_decimals, total_deposited, total_paid, total_payout_fees, total_gross_withdrawn, total_withdrawal_fees, total_service_fees, free_balance, block_number, block_time, observed_at) VALUES (?, 'base-mainnet', 'base', ?, ?, 6, ?, '0', '0', '0', '0', '0', ?, '1', ?, ?)",
        )
        .bind(projectId, vault, usdc, freeBalance, freeBalance, nowIso, observedAt),
    ]);
  }

  async function seedReservedCase(projectId: string, caseId: string, gross: string) {
    const terms = JSON.stringify({ currency: "USDC", decimals: 6, network: "base" });
    await db.batch([
      db
        .prepare(
          "INSERT INTO security_cases (id, project_id, advisory_repository, reporter_github_id, reporter_github_login, submission_state, received_at, verified_at, verified_by_github_id, policy_revision, terms, receipt_state, remediation_state, award_state, payment_state, disclosure_state, recognition, appeal_state, revision, created_at, updated_at, root_cause_key) VALUES (?, ?, 'owner/repo', ?, 'reporter', 'verified', ?, ?, '7', 1, ?, 'confirmed', 'resolved', 'approved', 'not-applicable', 'embargoed', 'private', 'none', 3, ?, ?, ?)",
        )
        .bind(caseId, projectId, reporterId, nowIso, nowIso, terms, nowIso, nowIso, `root-${caseId}`),
      db
        .prepare("INSERT INTO security_award_reservations (case_id, project_id, root_cause_key, policy_revision, gross_minor, currency, reserved_at) VALUES (?, ?, ?, 1, ?, 'USDC', ?)")
        .bind(caseId, projectId, `root-${caseId}`, gross, nowIso),
    ]);
  }

  async function seedObligation(projectId: string, caseId: string, obligationId: string, createdAt: string) {
    const sourceDigest = obligationId.slice(2);
    await db.batch([
      db
        .prepare(
          "INSERT INTO security_settlements (case_id, obligation_id, source_digest, network, vault, asset, asset_decimals, gross_base, fee_base, reporter_github_id, approved_by, approved_at, case_revision, deployment) VALUES (?, ?, ?, 'base-mainnet', ?, ?, 6, '1000000', '250000', ?, ?, ?, 4, '{}')",
        )
        .bind(caseId, obligationId, sourceDigest, vault, usdc, reporterId, payerId, createdAt),
      db
        .prepare(
          "INSERT INTO security_payment_obligations (id, project_id, github_user_id, network, chain, vault, asset_address, asset_decimals, gross_base, fee_base, source_digest, state, created_at) VALUES (?, ?, ?, 'base-mainnet', 'base', ?, ?, 6, '1000000', '250000', ?, 'reserved', ?)",
        )
        .bind(obligationId, projectId, reporterId, vault, usdc, sourceDigest, createdAt),
    ]);
  }

  async function setObservedAt(projectId: string, observedAt: string) {
    await db
      .prepare("UPDATE security_vault_snapshots SET observed_at = ? WHERE project_id = ?")
      .bind(observedAt, projectId)
      .run();
  }

  async function readFunds(projectId: string, atMillis = nowMs) {
    return Effect.runPromise(Effect.provide(readSecurityProgramFunds(projectId, programTerms, atMillis), d1(db)));
  }

  async function tryPrepare(projectId: string, caseId: string, atMillis = nowMs) {
    const layers = Layer.mergeAll(d1(db), webCrypto, settableClock(atMillis).layer);
    const program = Effect.gen(function* () {
      const loaded = yield* escrowProgram(caseId);
      const deployment = loaded?.deployments[0];
      if (loaded === undefined || deployment === undefined) throw new Error("missing seeded escrow program");
      const reporter: CaseContext = { caseId, revision: 3, reporterGithubId: reporterId, actorGithubId: reporterId };
      yield* consentEscrow(reporter, deployment, (detail) =>
        Effect.succeed([
          sql`UPDATE security_cases SET revision = 4 WHERE id = ${caseId} AND revision = 3`,
          sql`INSERT INTO security_case_events (case_id, case_revision, kind, actor_github_id, actor_role, idempotency_key, detail, at) VALUES (${caseId}, 4, 'consent-payment', ${reporterId}, 'reporter', ${`consent-${caseId}`}, ${JSON.stringify(detail)}, ${nowIso})`,
        ]),
      );
      const payer: CaseContext = { caseId, revision: 4, reporterGithubId: reporterId, actorGithubId: payerId };
      const award: ApprovedAward = {
        caseId,
        projectId,
        caseRevision: 4,
        termsRevision: 1,
        direct: false,
        split: "StandardSplit",
        grossBaseUnits: "1000000",
        asset: usdc,
        network: "Base",
        rootCauseKey: `root-${caseId}`,
        approvedAt: nowIso,
      };
      const outcome = yield* Effect.exit(
        prepareEscrow(payer, "base-mainnet", award, loaded, (detail) =>
          Effect.succeed([
            sql`UPDATE security_cases SET revision = 5 WHERE id = ${caseId} AND revision = 4`,
            sql`INSERT INTO security_case_events (case_id, case_revision, kind, actor_github_id, actor_role, idempotency_key, detail, at) VALUES (${caseId}, 5, 'prepare-payment', ${payerId}, 'financial', ${`prepare-${caseId}`}, ${JSON.stringify(detail)}, ${nowIso})`,
          ]),
        ),
      );
      if (Exit.isSuccess(outcome)) return { ok: true as const };
      const failure = Cause.squash(outcome.cause);
      return {
        ok: false as const,
        reason: failure instanceof DirectRefused ? failure.reason : String(failure),
      };
    });
    return Effect.runPromise(Effect.provide(program, layers));
  }

  it(`rejects future-dated, calendar-overflow, timezone-offset, and non-canonical observed_at in readSecurityProgramFunds (${programCitation})`, async () => {
    const projectId = "proj-bad-snapshots";
    await seedProject(projectId, nowIso);
    await seedReservedCase(projectId, "sc_reserved_cutoff", "1000000");
    await seedObligation(projectId, "sc_reserved_cutoff", `0x${"a".repeat(64)}`, "2026-06-01T12:00:00.500Z");

    const invalidCases: ReadonlyArray<{ readonly observedAt: string; readonly atMillis: number }> = [
      { observedAt: "2026-06-01T12:00:00.001Z", atMillis: nowMs },
      { observedAt: "2026-06-01T12:05:00.000Z", atMillis: nowMs },
      { observedAt: "2026-02-30T00:00:00.000Z", atMillis: Date.parse("2026-03-02T00:05:00.000Z") },
      { observedAt: "2026-06-01T14:00:00.000+02:00", atMillis: nowMs },
      { observedAt: "2026-06-01T12:00:00Z", atMillis: nowMs },
      { observedAt: "Jun 1 2026 11:55:00 GMT", atMillis: nowMs },
      { observedAt: "1970-01-01T00:00:00.000Z", atMillis: 1_000 },
      { observedAt: "not-a-timestamp", atMillis: nowMs },
      { observedAt: "", atMillis: nowMs },
      { observedAt: new Date(nowMs - snapshotMaxAgeMillis - 1).toISOString(), atMillis: nowMs },
    ];

    for (const entry of invalidCases) {
      await setObservedAt(projectId, entry.observedAt);
      const read = await readFunds(projectId, entry.atMillis);
      expect(read, `expected fail-closed for observed_at=${JSON.stringify(entry.observedAt)}`).toEqual({
        funds: undefined,
        guards: [],
      });
    }

    await setObservedAt(projectId, nowIso);
    expect(await readFunds(projectId, Number.NaN)).toEqual({ funds: undefined, guards: [] });
    expect(await readFunds(projectId, Number.POSITIVE_INFINITY)).toEqual({ funds: undefined, guards: [] });
  });

  it(`fails closed in outstandingReservations when snapshot.observed_at is non-canonical instead of dropping active reservations (${bountyCitation})`, async () => {
    const projectId = "proj-cutoff-bypass";
    await seedProject(projectId, nowIso);
    await seedReservedCase(projectId, "sc_cutoff_active", "1000000");
    await seedObligation(projectId, "sc_cutoff_active", `0x${"b".repeat(64)}`, "2026-06-01T12:00:00.500Z");

    const nonCanonical = [
      "2026-06-01T14:00:00.000+02:00",
      "2026-06-01T12:00:00Z",
      "Jun 1 2026 11:55:00 GMT",
      "2026-02-30T00:00:00.000Z",
      "not-a-timestamp",
    ];

    for (const observedAt of nonCanonical) {
      const outcome = await Effect.runPromise(
        Effect.provide(
          Effect.exit(
            outstandingReservations(projectId, programTerms.amount, "base-mainnet", {
              asset_address: usdc,
              observed_at: observedAt,
            }),
          ),
          d1(db),
        ),
      );
      expect(Exit.isFailure(outcome), `expected failure for observed_at=${JSON.stringify(observedAt)}`).toBe(true);
      if (Exit.isFailure(outcome)) {
        const failure = Cause.squash(outcome.cause);
        expect(failure).toBeInstanceOf(ReservationsUnreadable);
      }
    }

    const validOutstanding = await Effect.runPromise(
      Effect.provide(
        outstandingReservations(projectId, programTerms.amount, "base-mainnet", {
          asset_address: usdc,
          observed_at: nowIso,
        }),
        d1(db),
      ),
    );
    expect(validOutstanding).toBe(1_000_000n);
  });

  it(`refuses prepareEscrow on future-dated or non-canonical vault snapshots and still accepts exact fresh UTC boundaries (${bountyCitation})`, async () => {
    const badScenarios = [
      { projectId: "proj-prep-future", caseId: "sc_prep_future", observedAt: "2026-06-01T12:05:00.000Z", atMillis: nowMs },
      { projectId: "proj-prep-rollover", caseId: "sc_prep_rollover", observedAt: "2026-02-30T00:00:00.000Z", atMillis: Date.parse("2026-03-02T00:05:00.000Z") },
      { projectId: "proj-prep-offset", caseId: "sc_prep_offset", observedAt: "2026-06-01T14:00:00.000+02:00", atMillis: nowMs },
      { projectId: "proj-prep-rfc2822", caseId: "sc_prep_rfc2822", observedAt: "Jun 1 2026 11:55:00 GMT", atMillis: nowMs },
      { projectId: "proj-prep-seconds", caseId: "sc_prep_seconds", observedAt: "2026-06-01T12:00:00Z", atMillis: nowMs },
    ];

    for (const scenario of badScenarios) {
      await seedProject(scenario.projectId, scenario.observedAt);
      await seedReservedCase(scenario.projectId, scenario.caseId, "1000000");
      const result = await tryPrepare(scenario.projectId, scenario.caseId, scenario.atMillis);
      expect(result, `expected paymentVaultUnverified for ${scenario.projectId}`).toEqual({
        ok: false,
        reason: "paymentVaultUnverified",
      });
      const rows = (
        await db.prepare("SELECT case_id FROM security_settlements WHERE case_id = ?").bind(scenario.caseId).all()
      ).results;
      expect(rows).toEqual([]);
    }

    const exactNowProject = "proj-prep-exact-now";
    await seedProject(exactNowProject, nowIso);
    await seedReservedCase(exactNowProject, "sc_prep_exact_now", "1000000");
    expect((await readFunds(exactNowProject, nowMs)).funds?.availableMinor).toBe("0");
    expect(await tryPrepare(exactNowProject, "sc_prep_exact_now", nowMs)).toEqual({ ok: true });

    const exactBoundaryIso = new Date(nowMs - snapshotMaxAgeMillis).toISOString();
    const boundaryProject = "proj-prep-exact-boundary";
    await seedProject(boundaryProject, exactBoundaryIso);
    await seedReservedCase(boundaryProject, "sc_prep_exact_boundary", "1000000");
    expect((await readFunds(boundaryProject, nowMs)).funds?.snapshotAt).toBe(exactBoundaryIso);
    expect(await tryPrepare(boundaryProject, "sc_prep_exact_boundary", nowMs)).toEqual({ ok: true });
  });
});
