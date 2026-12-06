// spec/backend/backlogRule.md, "Story: Keep the lists to projects whose maintainers are keeping up"
import { Effect, Layer, ManagedRuntime } from "effect";
import { d1 } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/backend__backlogRule.conformance.ts";
import type { Backlog, BacklogRead, Event, ListRead } from "../../gen/backend__backlogRule.ts";
import { backlogNotices } from "../../src/projects/backlogNotices.vibe";
import { type BacklogCountRow, type BacklogProjectManifest, backlogState } from "../../src/projects/backlogRule.ts";
import { applyCatchUpChange, transitionProblem } from "../../src/projects/owner/definition.ts";

const hourMs = 3_600_000;
const projectId = "backlog-driver";
const repos = ["owner/repo-0", "owner/repo-1"] as const;

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(hourMs);
const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), clock.layer));

interface Track {
  active: boolean;
  exempt: boolean;
  now: number;
  browser: ListRead;
  server: ListRead;
  catchingUp: boolean;
  catchUpUntil: number;
  catchUpStartedAt: number;
  catchUpStartMonth: number;
  catchUpHistory: number[];
  wasOut: boolean;
}

const fresh = (): Track => ({
  active: true,
  exempt: false,
  now: 1,
  browser: "ListLoading",
  server: "ListLoading",
  catchingUp: false,
  catchUpUntil: 0,
  catchUpStartedAt: 0,
  catchUpStartMonth: 0,
  catchUpHistory: [],
  wasOut: false,
});

let track = fresh();

function isoHours(hours: number): string {
  return new Date(hours * hourMs).toISOString();
}

function isoMonth(month: number): string {
  const year = Math.floor(month / 100);
  const mm = Math.max(1, Math.min(12, month % 100));
  return `${String(year).padStart(4, "0")}-${String(mm).padStart(2, "0")}-01T00:00:00.000Z`;
}

function fullManifest(overrides: {
  readonly status?: string;
  readonly exempt?: boolean;
  readonly catchUpUntil?: string;
  readonly catchUpHistory?: ReadonlyArray<{ readonly startedAt: string }>;
} = {}): Record<string, unknown> {
  const status = overrides.status ?? (track.active ? "active" : "paused");
  const exempt = overrides.exempt ?? track.exempt;
  const slopbot: Record<string, unknown> = {};
  if (overrides.catchUpUntil !== undefined) slopbot.catchUpUntil = overrides.catchUpUntil;
  if (overrides.catchUpHistory !== undefined) slopbot.catchUpHistory = overrides.catchUpHistory;
  return {
    schemaVersion: "1",
    id: projectId,
    slug: projectId,
    name: "Backlog Driver",
    eyebrow: "Open-source project",
    headline: "Backlog conformance test project.",
    description: "Exercises the backlog rule shell against generated spec.",
    listingTier: "community",
    status,
    steward: {
      displayName: "member-1",
      kind: "individual",
      github: { actorId: "1", nodeId: "U_1", login: "member-1", type: "User", profileUrl: "https://github.com/member-1" },
      website: null,
    },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: "1001", repositoryNodeId: "R_1001", proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/${repos[0]}/blob/${"a".repeat(40)}/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [
      { id: repos[0], displayName: repos[0], githubUrl: `https://github.com/${repos[0]}`, description: "Research tooling repository.", integrationBranch: "main" },
    ],
    skill: { id: `contribute-to-${projectId}`, publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: `/projects/${projectId}/skill.md` },
    reviewSkill: { id: `review-${projectId}-contributions`, sourcePath: "skills/project-reviewer-template" },
    reward: {
      kind: "monthly-pool",
      currency: "USDC",
      chain: "base",
      rewardStartAt: "2026-11-01T00:00:00.000Z",
      cycle: "calendar-month-utc",
      monthlyCapMinor: "1000000000",
      monthlyCapDisplay: "$1,000",
      committedMinor: "0",
      paymentMode: "disabled",
      feeBasisPoints: 100,
      unusedFunds: "rollover-without-cap-increase",
      fundingState: "pledged",
    },
    ...(exempt ? { securityBounty: { status: "paused", rewardMode: "bounty-only", fundingPolicy: "after-approval", currency: "USDC", chain: "base", funding: { state: "pledged", committedMinor: "0" }, split: { researcherBasisPoints: 9000, slopBasisPoints: 1000 }, sponsor: { githubId: null, githubLogin: null }, approvers: { technical: [], financial: [], dispute: [] }, tiers: [{ severity: "high", minMinor: "1000000", maxMinor: "2000000" }], settlement: { deployments: [] } } } : {}),
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: `funding/${projectId}`, addresses: [] },
    contribution: {
      approvedScope: "Bug fixes.",
      contributionGuide: "Small PRs.",
      supportedTasks: "Fixes.",
      requiredTests: "Tests.",
      reviewExpectations: "Clean diffs.",
      securityContact: "security@example.org",
      closurePolicy: "Close duplicates.",
      maintainerNotes: "",
    },
    links: { repository: `https://github.com/${repos[0]}`, issues: `https://github.com/${repos[0]}/issues` },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    ...(Object.keys(slopbot).length > 0 ? { slopbot } : {}),
  };
}

function projectManifestForRule(): BacklogProjectManifest {
  return {
    id: projectId,
    status: track.active ? "active" : "paused",
    listingTier: "community",
    reward: { kind: "monthly-pool", monthlyCapMinor: "1000000" },
    ...(track.exempt ? { securityBounty: { rewardMode: "bounty-only" } } : {}),
    ...(track.catchingUp ? { slopbot: { catchUpUntil: isoHours(track.catchUpUntil), catchUpHistory: track.catchUpHistory.map((h) => ({ startedAt: isoHours(h) })) } } : {}),
  };
}

async function seedProject(): Promise<void> {
  const manifest = JSON.stringify(fullManifest());
  const digest = "0".repeat(64);
  const at = isoHours(1);
  await db.batch([
    db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'driver', ?)").bind(projectId, manifest, digest, at),
    db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)").bind(projectId, manifest, digest, at, at),
  ]);
}

async function syncProjectRow(): Promise<void> {
  const manifest = JSON.stringify(fullManifest({
    ...(track.catchingUp ? { catchUpUntil: isoHours(track.catchUpUntil) } : {}),
    ...(track.catchUpHistory.length > 0 ? { catchUpHistory: track.catchUpHistory.map((h) => ({ startedAt: isoHours(h) })) } : {}),
  }));
  const current = await db.prepare("SELECT revision FROM projects WHERE id = ?").bind(projectId).all();
  const nextRevision = Number(current.results[0]?.revision ?? 0) + 1;
  const digest = "0".repeat(64);
  const at = isoHours(track.now);
  await db.batch([
    db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'driver', ?)").bind(projectId, nextRevision, manifest, digest, at),
    db.prepare("UPDATE projects SET revision = ?, status = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?").bind(nextRevision, track.active ? "active" : "paused", manifest, digest, at, projectId),
  ]);
}

async function readRowsFromDb(): Promise<ReadonlyArray<BacklogCountRow>> {
  const found = await db.prepare("SELECT observed_at, waiting_outside, last_merged_at FROM repository_merge_activity WHERE project_id = ? AND observed_at IS NOT NULL").bind(projectId).all();
  return found.results.map((row) => ({
    observedAt: typeof row.observed_at === "string" ? row.observed_at : "",
    waitingOutside: row.waiting_outside === null ? null : Number(row.waiting_outside),
    lastMergedAt: typeof row.last_merged_at === "string" ? row.last_merged_at : null,
  }));
}

async function readModelReads(): Promise<BacklogRead[]> {
  const found = await db.prepare("SELECT repository, observed_at, waiting_outside, last_merged_at FROM repository_merge_activity WHERE project_id = ?").bind(projectId).all();
  const byKey = new Map(found.results.map((row) => [typeof row.repository === "string" ? row.repository : "", row]));
  return repos.map((repo) => {
    const row = byKey.get(repo);
    if (row === undefined || typeof row.observed_at !== "string") return { read: false, waiting: 0, lastMergedAt: 0, observedAt: 0 };
    return {
      read: true,
      waiting: Number(row.waiting_outside ?? 0),
      lastMergedAt: typeof row.last_merged_at === "string" ? Math.floor(Date.parse(row.last_merged_at) / hourMs) : 0,
      observedAt: Math.floor(Date.parse(row.observed_at) / hourMs),
    };
  });
}

async function readSentKeys(): Promise<string[]> {
  const found = await db.prepare("SELECT event_key FROM notifications WHERE subject = ? ORDER BY event_key").bind(projectId).all();
  return found.results.map((row) => String(row.event_key));
}

async function dispatch(event: Event, by: string): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "observeStatus": {
      if (by !== "registry" || event.active === track.active) return "refused";
      track.active = event.active;
      await syncProjectRow();
      return "accepted";
    }
    case "observeExempt": {
      if (by !== "registry" || event.exempt === track.exempt) return "refused";
      track.exempt = event.exempt;
      await syncProjectRow();
      return "accepted";
    }
    case "observeClock": {
      if (by !== "slopbot-schedule" || event.now <= track.now) return "refused";
      track.now = event.now;
      clock.set(track.now * hourMs);
      return "accepted";
    }
    case "storeRead": {
      if (by !== "slopbot-schedule" || event.repository < 0 || event.repository >= repos.length || event.waiting < 0 || event.lastMergedAt < 0) return "refused";
      const repoKey = repos[event.repository];
      const observedAt = isoHours(track.now);
      const lastMergedAt = event.lastMergedAt === 0 ? null : isoHours(event.lastMergedAt);
      await db.prepare(`INSERT INTO repository_merge_activity (project_id, repository, observed_at, waiting_outside, last_merged_at, attempted_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, repository) DO UPDATE SET observed_at = excluded.observed_at, waiting_outside = excluded.waiting_outside, last_merged_at = excluded.last_merged_at, attempted_at = excluded.attempted_at`)
        .bind(projectId, repoKey, observedAt, event.waiting, lastMergedAt, observedAt).run();
      const rows = await readRowsFromDb();
      const state = backlogState(projectManifestForRule(), rows, track.now * hourMs);
      track.wasOut = track.wasOut || state.outOfRotation;
      return "accepted";
    }
    case "failRead": {
      if (by !== "slopbot-schedule" || event.repository < 0 || event.repository >= repos.length) return "refused";
      return "accepted";
    }
    case "browserRead": {
      if (by !== "browser") return "refused";
      track.browser = event.ok ? "ListReady" : "ListFailed";
      return "accepted";
    }
    case "serverRead": {
      if (by !== "server") return "refused";
      track.server = event.ok ? "ListReady" : "ListFailed";
      return "accepted";
    }
    case "startCatchUp": {
      if (by !== "owner" || track.catchingUp || event.until <= track.now) return "refused";
      const nowIso = isoMonth(event.nowMonth);
      const untilIso = new Date(Date.parse(nowIso) + (event.until - track.now) * hourMs).toISOString();
      const priorHistory = track.catchUpStartMonth > 0 ? [{ startedAt: isoMonth(track.catchUpStartMonth) }] : undefined;
      const previous = fullManifest({ ...(priorHistory === undefined ? {} : { catchUpHistory: priorHistory }) });
      const next = fullManifest({ catchUpUntil: untilIso, ...(priorHistory === undefined ? {} : { catchUpHistory: priorHistory }) });
      if (transitionProblem(previous, next, nowIso) !== undefined) return "refused";
      const applied = applyCatchUpChange(previous, next, nowIso);
      if (typeof applied !== "object" || applied === null) return "refused";
      track.catchingUp = true;
      track.catchUpUntil = event.until;
      track.catchUpStartedAt = track.now;
      track.catchUpStartMonth = event.nowMonth;
      await syncProjectRow();
      return "accepted";
    }
    case "moveCatchUp": {
      if (by !== "owner" || !track.catchingUp || event.until <= track.now) return "refused";
      const baseNow = Math.max(track.now, track.catchUpStartedAt);
      const prevUntilHours = Math.max(baseNow + 1, track.catchUpUntil);
      const previous = fullManifest({ catchUpUntil: isoHours(prevUntilHours), catchUpHistory: [{ startedAt: isoHours(track.catchUpStartedAt) }] });
      const next = fullManifest({ catchUpUntil: isoHours(event.until), catchUpHistory: [{ startedAt: isoHours(track.catchUpStartedAt) }] });
      if (event.until > prevUntilHours && transitionProblem(previous, next, isoHours(baseNow)) !== undefined) return "refused";
      if (event.until - track.catchUpStartedAt > 336) return "refused";
      track.catchUpUntil = event.until;
      await syncProjectRow();
      return "accepted";
    }
    case "endCatchUp": {
      if (by !== "owner" || !track.catchingUp) return "refused";
      track.catchingUp = false;
      track.catchUpUntil = 0;
      await syncProjectRow();
      return "accepted";
    }
    case "recordCatchUp": {
      if (by !== "slopbot-schedule" || !track.catchingUp || track.catchUpHistory.includes(track.catchUpStartedAt)) return "refused";
      track.catchUpHistory = [...track.catchUpHistory, track.catchUpStartedAt];
      await syncProjectRow();
      return "accepted";
    }
    case "sendNotice": {
      if (by !== "slopbot-schedule" || event.kind === "none") return "refused";
      const rows = await readRowsFromDb();
      const notices = backlogNotices([{ projectId, manifest: projectManifestForRule() }], new Map([[projectId, rows]]), track.now * hourMs);
      const due = notices[0];
      if (due === undefined) return "refused";
      const dueKind = due.eventKey.endsWith(":preview") ? "preview" : due.eventKey.includes(":out:") ? "out" : "warn";
      if (event.kind !== dueKind) return "refused";
      const sent = await readSentKeys();
      if (sent.includes(event.key)) return "refused";
      const at = isoHours(track.now);
      await runtime.runPromise(Effect.gen(function* () {
        const database = yield* d1(db).pipe(() => Effect.succeed(db));
        yield* Effect.tryPromise(() => database.prepare("INSERT INTO notifications (event_key, recipient_github_id, kind, subject, detail, action_path, source_at, created_at) VALUES (?, '1', 'project_revision', ?, ?, '/projects/backlog-driver/manage', ?, ?)").bind(event.key, projectId, due.detail, at, at).run());
      }));
      return "accepted";
    }
  }
}

async function observe(): Promise<Backlog> {
  return {
    active: track.active,
    exempt: track.exempt,
    now: track.now,
    reads: await readModelReads(),
    browser: track.browser,
    server: track.server,
    catchingUp: track.catchingUp,
    catchUpUntil: track.catchUpUntil,
    catchUpStartedAt: track.catchUpStartedAt,
    catchUpStartMonth: track.catchUpStartMonth,
    catchUpHistory: [...track.catchUpHistory],
    wasOut: track.wasOut,
    sentKeys: await readSentKeys(),
  };
}

await seedProject();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    track = fresh();
    clock.set(hourMs);
    await seedProject();
  },
  dispatch: (_key, event: Event, by) => dispatch(event, typeof by === "string" ? by : ""),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["backlog"], walks: 6, steps: 14 };
