// spec/security/privateReports.md, "Only a current administrator turns it on, on a public repository that has Slopbot"; spec/security/privateReports.md, "A new report needs the switch on and the same public repository with Slopbot on it now"
import { Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { D1, type Statement, d1, sql } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { Authority } from "@repo/ports/backend";
import type { Driver, Options } from "../../gen/security__privateReports.conformance.ts";
import type { Event, PrivateReports, Read, RepositoryRead } from "../../gen/security__privateReports.ts";
import type { ReceiptTerms } from "../../gen/security__terms.ts";
import { objectKey } from "../../src/intake/attempt.vibe";
import { unlistedOutcome, unlistedRecord } from "../../src/privateReports/record.vibe";
import { slopReceipt } from "../../src/receipt/statements.vibe";
import { receiptNotices } from "../support/intake/notices.vibe";

type Outcome = "accepted" | "refused";

const project = "private-reports-conformance";
const repository = "slop-test/private";
const repositoryId = "6101";
const epoch = Date.UTC(2031, 0, 1);
const dayMs = 24 * 60 * 60 * 1000;
const readable: RepositoryRead = { sameRepository: "ReadYes", publicRepository: "ReadYes", installed: "ReadYes" };
const unpaid: ReceiptTerms = { revision: 1, publishedAt: 0, receivedAt: 1, paidTerms: false, scoped: false, fundingPolicy: "AfterApproval", eligibility: "InScopeSecurity", offeredGross: [0], split: "StandardSplit", asset: "", excludedFindings: [] };

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(epoch);
let day = 1;
let reports = 0;
let live: RepositoryRead = readable;

const authority = Layer.succeed(Authority, {
  repository: (read) => Effect.succeed({
    ...read,
    permission: "PermissionDenied" as const,
    ...(live.installed === "ReadNo"
      ? { installation: "InstallationMissing" as const }
      : live.sameRepository !== "ReadYes" || live.installed === "ReadUnavailable"
        ? { installation: "InstallationUnavailable" as const }
        : { installation: "Installed" as const, ...(live.publicRepository === "ReadUnavailable" ? {} : { repositoryPublic: live.publicRepository === "ReadYes" }) }),
  }),
});
const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto, clock.layer, authority, receiptNotices));

const at = () => new Date(epoch + (day - 1) * dayMs + 1000 + reports).toISOString();

function manifest(tier: "unlisted" | "community"): string {
  return JSON.stringify({ id: project, status: "paused", listingTier: tier, authority: { repositoryId }, repositories: [{ id: repository }], reward: { paymentMode: "disabled", committedMinor: "0", monthlyCapMinor: "0" }, funding: { addresses: [] } });
}

async function tierOf(): Promise<string | undefined> {
  const [row] = (await db.prepare("SELECT json_extract(manifest, '$.listingTier') AS tier FROM projects WHERE id = ?").bind(project).all()).results;
  return row === undefined ? undefined : String(row.tier);
}

async function opened(): Promise<void> {
  const text = manifest("unlisted");
  await db.batch([
    db.prepare("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,1,?,?,'Opened',?)").bind(project, text, "a".repeat(64), at()),
    db.prepare("INSERT INTO projects(id,status,revision,manifest,manifest_sha256,created_at,updated_at) VALUES(?,'paused',1,?,?,?,?)").bind(project, text, "a".repeat(64), at(), at()),
  ]);
}

async function switchedTo(on: boolean, by: number): Promise<void> {
  await db.prepare("INSERT INTO private_report_switches (project_id, repository_id, enabled, actor_github_id, actor_github_login, changed_at) VALUES (?, ?, ?, ?, ?, ?)").bind(project, repositoryId, on ? 1 : 0, String(by), `member-${by}`, at()).run();
}

async function listed(): Promise<Outcome> {
  const tier = await tierOf();
  if (tier === "community") return "refused";
  if (tier === undefined) await opened();
  const text = manifest("community");
  await db.batch([
    db.prepare("INSERT INTO project_revisions(project_id,revision,manifest,manifest_sha256,reason,created_at) VALUES(?,2,?,?,'Listed',?)").bind(project, text, "b".repeat(64), at()),
    db.prepare("UPDATE projects SET revision=2, manifest=?, manifest_sha256=?, updated_at=? WHERE id=?").bind(text, "b".repeat(64), at(), project),
  ]);
  return "accepted";
}

async function received(repositoryRead: RepositoryRead): Promise<Outcome> {
  live = repositoryRead;
  const nowMs = epoch + (day - 1) * dayMs + 1000 + reports;
  clock.set(nowMs);
  const answer = await runtime.runPromise(unlistedOutcome(project, "44", nowMs));
  const name = String(++reports).padStart(4, "0");
  const submissionId = `ss_private_conformance_${name}`;
  const digest = name.padEnd(64, "0");
  const written = await runtime.runPromiseExit(Effect.gen(function* () {
    const statements: ReadonlyArray<Statement> = yield* slopReceipt({
      caseId: `sc_private_conformance_${name}`, submissionId, projectId: project, repository, reporter: { githubId: "44", login: "member-44" }, idempotencyKey: `private-driver-${name}`.padEnd(24, "0"), marker: "f".repeat(32),
      receivedAt: at(), policyRevision: 1, terms: undefined, receiptTerms: { ...unpaid, receivedAt: nowMs },
      report: { key: objectKey(submissionId, 1, digest), digest, bytes: 64 }, ownerGithubId: null, unbanned: answer === "Accepts" ? sql`1` : sql`0`,
    });
    return yield* (yield* D1).batch(statements);
  }));
  if (answer === "Accepts" && Exit.isFailure(written)) throw new Error("an accepted report was not stored");
  return answer === "Accepts" ? "accepted" : "refused";
}

async function observed(): Promise<PrivateReports> {
  const tier = await tierOf();
  const record = await runtime.runPromise(unlistedRecord(project));
  const [counts] = (await db.prepare("SELECT COUNT(*) AS received, COALESCE(SUM(substr(received_at, 1, 10) = ?), 0) AS today FROM security_submission_intake").bind(new Date(epoch + (day - 1) * dayMs).toISOString().slice(0, 10)).all()).results;
  return {
    record: tier === undefined ? "NoRecord" : tier === "unlisted" ? "UnlistedRecord" : "ListedProject",
    on: record?.enabled ?? false,
    day,
    today: Number(counts?.today ?? 0),
    received: Number(counts?.received ?? 0),
  };
}

async function turned(on: boolean, by: number, administrator: Read, repositoryRead: RepositoryRead): Promise<Outcome> {
  const state = await observed();
  if (by <= 0) return "refused";
  if (!on) {
    if (!state.on || administrator !== "ReadYes") return "refused";
    await switchedTo(false, by);
    return "accepted";
  }
  const everyRead = [administrator, repositoryRead.sameRepository, repositoryRead.publicRepository, repositoryRead.installed];
  if (state.record === "ListedProject" || everyRead.some((read) => read !== "ReadYes")) return "refused";
  if (state.record === "NoRecord") await opened();
  await switchedTo(true, by);
  return "accepted";
}

async function dispatched(event: Event, by: number): Promise<Outcome> {
  switch (event.type) {
    case "turnOn":
      return turned(true, by, event.administrator, event.repository);
    case "turnOff":
      return turned(false, by, event.administrator, readable);
    case "receive":
      return received(event.repository);
    case "nextDay":
      if (day >= 3) return "refused";
      day += 1;
      return "accepted";
    case "listProject":
      return listed();
  }
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    clock.set(epoch);
    day = 1;
    reports = 0;
    live = readable;
  },
  dispatch: (_key, event: Event, by) => dispatched(event, Number(by ?? 0)),
  observe: () => observed(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["privateReports"], walks: 12, steps: 24 };
