// spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { Effect, Layer, ManagedRuntime } from "effect";
import { D1, DatabaseFailure, d1, sql } from "@repo/platform/d1";
import { Roles } from "@repo/platform/roles";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Authority as RepositoryAuthority, ProjectParticipation, type ProjectView, Registry, SubmissionFeeRates } from "@repo/ports/backend";
import { afterAll, describe, expect, it } from "vitest";
import { depositAsk } from "../src/deposit/ask.vibe";
import { ReportDepositSettings } from "../src/deposit/settings.vibe";
import { ReportingPrograms } from "../src/receipt/program.vibe";

const projectId = "deposit-exempt-failure";
const repository = "slop-test/deposit";
const reporter = "8500001";
const at = "2031-01-01T00:00:00.000Z";
const rateAt = "2030-12-31T23:00:00.000Z";

const mf = startWorker({ d1: { SLOP_DB: "deposit-exempt-failure" }, r2: ["SECURITY_REPORTS"] });
const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
const db = await database(mf, "SLOP_DB");

const manifest = JSON.stringify({ id: projectId, status: "active" });
await db.batch([
  db.prepare("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,1,?,?,'Deposit exempt failure',?)").bind(projectId, manifest, "a".repeat(64), rateAt),
  db.prepare("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'active',1,?,?,?,?)").bind(projectId, manifest, "a".repeat(64), rateAt, rateAt),
]);

const fixture: ProjectView = {
  projectId, revision: 1, manifestSha256: "a".repeat(64), rowStatus: "Active", manifestStatus: "Active", listingTier: "Community",
  retirement: "NotRetired", stewardGithubId: "1", stewardAccount: "UserSteward", listing: { fromApplication: false }, repositories: [{ id: "5101", nodeId: "R_deposit", fullName: repository, integrationBranch: "main", aliases: [] }], closureConsent: false,
};

const readFailure = () => Effect.fail(new DatabaseFailure({ operation: "read", message: "exemption read failed" }));

function ports(options: { readonly programFails: boolean; readonly exemptionFails: boolean; readonly hasWriteAccess?: boolean; readonly rolesFails?: boolean; readonly authorityFails?: boolean }) {
  return Layer.mergeAll(
    Layer.succeed(Registry, { project: (id) => Effect.succeed(id === projectId ? { ...fixture, projectId } : undefined), byRepository: () => Effect.succeed(undefined), byPath: () => Effect.succeed(undefined), active: () => Effect.succeed([fixture]), pausedProjects: () => Effect.succeed([]), appendVaultRegistration: () => Effect.die(new Error("this test registers no vault")), fence: () => Effect.succeed(sql`1`) }),
    Layer.succeed(RepositoryAuthority, { repository: (read) => options.authorityFails === true ? readFailure() : Effect.succeed({ ...read, permission: options.hasWriteAccess === true ? "PermissionVerified" as const : "PermissionDenied" as const, installation: "Installed" as const }) }),
    Layer.succeed(Roles, {
      has: () => options.rolesFails === true ? readFailure() : Effect.succeed(false),
      isTeam: () => Effect.succeed(false),
      snapshot: () => Effect.succeed([]),
      ownerSession: () => Effect.succeed(undefined),
    }),
    Layer.succeed(ReportingPrograms, {
      current: () => options.programFails ? readFailure() : Effect.succeed({ repository, approvers: { technical: ["8500002", "8500003"], financial: ["8500005"], dispute: [], sponsor: [] }, status: "open", closesAt: undefined, acknowledgeHours: 0 }),
      atReceipt: () => Effect.succeed(undefined),
      unbanned: () => Effect.succeed(sql`1`),
    }),
    Layer.succeed(SubmissionFeeRates, {
      all: () => Effect.succeed([{ effectiveAt: rateAt, slopPerUsd: "395" }]),
      newest: () => Effect.succeed({ effectiveAt: rateAt, slopPerUsd: "395" }),
      append: () => Effect.die(new Error("this test appends no rate")),
    }),
    Layer.succeed(ProjectParticipation, { participated: () => options.exemptionFails ? readFailure() : Effect.succeed(false) }),
    Layer.succeed(ReportDepositSettings, { mode: "live" }),
  );
}

function runtimeOf(options: { readonly programFails: boolean; readonly exemptionFails: boolean; readonly hasWriteAccess?: boolean; readonly rolesFails?: boolean; readonly authorityFails?: boolean }) {
  return ManagedRuntime.make(Layer.mergeAll(d1(db), ports(options)));
}

const failing = runtimeOf({ programFails: true, exemptionFails: true });
const programOnly = runtimeOf({ programFails: true, exemptionFails: false });
const control = runtimeOf({ programFails: false, exemptionFails: false });
const writer = runtimeOf({ programFails: false, exemptionFails: true, hasWriteAccess: true });
const rolesFailing = runtimeOf({ programFails: false, exemptionFails: false, rolesFails: true });
const rolesFailingWriter = runtimeOf({ programFails: false, exemptionFails: false, rolesFails: true, hasWriteAccess: true });
const authorityFailing = runtimeOf({ programFails: false, exemptionFails: false, authorityFails: true });

afterAll(async () => {
  await Promise.all([failing.dispose(), programOnly.dispose(), control.dispose(), writer.dispose(), rolesFailing.dispose(), rolesFailingWriter.dispose(), authorityFailing.dispose()]);
  await mf.dispose();
});

async function ask(runtime: ReturnType<typeof runtimeOf>, caseId: string) {
  await db.prepare("INSERT INTO security_cases(id,project_id,advisory_repository,reporter_github_id,reporter_github_login,submission_state,receipt_state,remediation_state,award_state,payment_state,disclosure_state,recognition,appeal_state,revision,created_at,updated_at) VALUES(?,?,?,?,?,'claimed','received','not-started','not-applicable','not-applicable','embargoed','private','none',1,?,?)")
    .bind(caseId, projectId, repository, reporter, `member-${reporter}`, at, at).run();
  const asked = await runtime.runPromise(depositAsk({ caseId, projectId, reporterGithubId: reporter, at }));
  if (asked.statements.length > 0) {
    await runtime.runPromise(Effect.flatMap(D1, (found) => found.batch(asked.statements)));
  }
  const [row] = (await db.prepare("SELECT mode FROM security_report_deposits WHERE case_id=?").bind(caseId).all()).results;
  return { asked, row };
}

describe("depositAsk with failing exemption reads", () => {
  it("asks the deposit when the program and participation reads fail", async () => {
    const { asked, row } = await ask(failing, "sc_exemptfail_all");
    expect(asked.held).toBe(true);
    expect(asked.statements).toHaveLength(1);
    expect(row?.mode).toBe("asked");
  });

  it("asks the deposit when only the program read fails", async () => {
    const { asked, row } = await ask(programOnly, "sc_exemptfail_prog");
    expect(asked.held).toBe(true);
    expect(asked.statements).toHaveLength(1);
    expect(row?.mode).toBe("asked");
  });

  it("asks the deposit when the exemption reads succeed and the reporter is not exempt", async () => {
    const { asked, row } = await ask(control, "sc_exemptfail_ok");
    expect(asked.held).toBe(true);
    expect(asked.statements).toHaveLength(1);
    expect(row?.mode).toBe("asked");
  });

  it("preserves verified repository access when participation cannot be read", async () => {
    const { asked, row } = await ask(writer, "sc_exemptfail_writer");
    expect(asked.held).toBe(false);
    expect(asked.statements).toHaveLength(0);
    expect(row).toBeUndefined();
  });

  it("asks the deposit when the roles read fails", async () => {
    const { asked, row } = await ask(rolesFailing, "sc_exemptfail_roles");
    expect(asked.held).toBe(true);
    expect(asked.statements).toHaveLength(1);
    expect(row?.mode).toBe("asked");
  });

  it("preserves verified repository access when the roles read fails", async () => {
    const { asked, row } = await ask(rolesFailingWriter, "sc_exemptfail_roles_writer");
    expect(asked.held).toBe(false);
    expect(asked.statements).toHaveLength(0);
    expect(row).toBeUndefined();
  });

  it("asks the deposit when the repository access read fails", async () => {
    const { asked, row } = await ask(authorityFailing, "sc_exemptfail_authority");
    expect(asked.held).toBe(true);
    expect(asked.statements).toHaveLength(1);
    expect(row?.mode).toBe("asked");
  });
});
