// spec/backend/intakeCap.md, "Story: Pause new contributors while the review queue is full"
import { Layer, ManagedRuntime } from "effect";
import { d1 } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { IntakeCounts } from "@repo/ports/backend";
import type { Driver, Options } from "../../gen/backend__intakeCap.conformance.ts";
import type { Event, Intake, ListRead, ReviewOutcome, StoredCount } from "../../gen/backend__intakeCap.ts";
import { IntakeCountsLive } from "../../src/projects/mergeActivity/intakeCounts.vibe";
import { definitionProblem } from "../../src/projects/owner/definition.ts";

const hourMs = 3_600_000;
const countMaxAgeHours = 72;
const projectId = "intake-driver";
const repos = ["owner/intake-0", "owner/intake-1"] as const;

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const runtime = ManagedRuntime.make(Layer.provideMerge(IntakeCountsLive, d1(db)));

interface Track {
  cap: number;
  active: boolean;
  now: number;
  browser: ListRead;
  server: ListRead;
  reviewedBefore: boolean;
  outcome: ReviewOutcome;
  skipWhilePaused: boolean;
  wasPaused: boolean;
}

const fresh = (): Track => ({
  cap: 0,
  active: true,
  now: 1,
  browser: "ListLoading",
  server: "ListLoading",
  reviewedBefore: false,
  outcome: "NoReview",
  skipWhilePaused: false,
  wasPaused: false,
});

let track = fresh();

function isoHours(hours: number): string {
  return new Date(hours * hourMs).toISOString();
}

function manifestWithCap(cap: number): Record<string, unknown> {
  return {
    schemaVersion: "1",
    id: projectId,
    slug: projectId,
    name: "Intake Driver",
    eyebrow: "Open-source project",
    headline: "Intake cap conformance test project.",
    description: "Exercises the intake cap shell against generated spec.",
    listingTier: "community",
    status: track.active ? "active" : "paused",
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
    ...(cap === 0 ? {} : { slopbot: { intakeCap: cap } }),
  };
}

async function isPaused(cap: number): Promise<boolean> {
  if (!track.active || cap < 1) return false;
  const countsMap = await runtime.runPromise(IntakeCounts.use((svc) => svc.counts()));
  const rows = countsMap.get(projectId) ?? [];
  return rows.some((row) => {
    const observedHours = Math.floor(Date.parse(row.observedAt) / hourMs);
    return row.openOutside >= cap && track.now - observedHours <= countMaxAgeHours;
  });
}

async function readCounts(): Promise<StoredCount[]> {
  const found = await db.prepare("SELECT repository, observed_at, open_outside FROM repository_merge_activity WHERE project_id = ?").bind(projectId).all();
  const byKey = new Map(found.results.map((row) => [typeof row.repository === "string" ? row.repository : "", row]));
  return repos.map((repo) => {
    const row = byKey.get(repo);
    if (row === undefined || typeof row.observed_at !== "string" || row.open_outside === null) return { read: false, count: 0, observedAt: 0 };
    return {
      read: true,
      count: Number(row.open_outside),
      observedAt: Math.floor(Date.parse(row.observed_at) / hourMs),
    };
  });
}

async function dispatch(event: Event, by: string): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "setCap": {
      if (by !== "owner") return "refused";
      if (event.cap !== 0) {
        const problem = definitionProblem(manifestWithCap(event.cap), { escrow: false, securityBounty: false });
        if (problem !== undefined) return "refused";
      }
      track.cap = event.cap;
      track.wasPaused = track.wasPaused || (await isPaused(track.cap));
      return "accepted";
    }
    case "observeStatus": {
      if (by !== "registry" || event.active === track.active) return "refused";
      track.active = event.active;
      return "accepted";
    }
    case "observeClock": {
      if (by !== "slopbot-schedule" || event.now <= track.now) return "refused";
      track.now = event.now;
      return "accepted";
    }
    case "storeCount": {
      if (by !== "slopbot-schedule" || event.repository < 0 || event.repository >= repos.length || event.count < 0) return "refused";
      const repoKey = repos[event.repository];
      const observedAt = isoHours(track.now);
      await db.prepare(`INSERT INTO repository_merge_activity (project_id, repository, observed_at, open_outside, waiting_outside, attempted_at)
        VALUES (?, ?, ?, ?, 0, ?)
        ON CONFLICT(project_id, repository) DO UPDATE SET observed_at = excluded.observed_at, open_outside = excluded.open_outside, attempted_at = excluded.attempted_at`)
        .bind(projectId, repoKey, observedAt, event.count, observedAt).run();
      track.wasPaused = track.wasPaused || (await isPaused(track.cap));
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
    case "review": {
      if (by !== "slopbot") return "refused";
      const pausedNow = await isPaused(track.cap);
      if (pausedNow && event.outside && !track.reviewedBefore) {
        track.outcome = "SkippedForIntake";
        track.skipWhilePaused = true;
      } else {
        track.outcome = "Reviewed";
        track.reviewedBefore = true;
      }
      return "accepted";
    }
  }
}

async function observe(): Promise<Intake> {
  return {
    cap: track.cap,
    active: track.active,
    now: track.now,
    counts: await readCounts(),
    browser: track.browser,
    server: track.server,
    reviewedBefore: track.reviewedBefore,
    outcome: track.outcome,
    skipWhilePaused: track.skipWhilePaused,
    wasPaused: track.wasPaused,
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    track = fresh();
  },
  dispatch: (_key, event: Event, by) => dispatch(event, typeof by === "string" ? by : ""),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["intakeCap"], walks: 6, steps: 14 };
