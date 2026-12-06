// spec/slopbot/pointsDisputes.md, "Story: A recipient disputes their own current Points record privately"
import { Effect, Layer, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { Caller, Unauthenticated } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { noticePorts } from "@repo/operations/live";
import { type RevisionBody, pointRevisionId } from "@repo/points/client";
import { type Lease, type Triage, disputeSource, triageDispute } from "@repo/points/live";
import type { Driver, Options } from "../../gen/slopbot__pointsDisputes.conformance.ts";
import type { Dispute, DraftChoice, Escalation, Event, Notice, Resolution } from "../../gen/slopbot__pointsDisputes.ts";
import { pointsDisputeRoutes } from "../../src/disputes/internalRoute.vibe";
import { recordCalls } from "../../src/route/calls.vibe";
import type { CallRecord } from "../../src/route/route.vibe";

const epoch = Date.UTC(2031, 0, 1);
const moderators = new Set([18633264, 202660855]);
const resolutionSeconds = 7 * 24 * 60 * 60;
const recordedAt = "2030-12-01T00:00:00.000Z";

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(epoch);
const unauthenticated = Layer.succeed(Caller, { current: () => Effect.fail(new Unauthenticated()) });
const services = Layer.mergeAll(d1(db), webCrypto, clock.layer, noticePorts, unauthenticated);
const runtime = ManagedRuntime.make(services);
const internalWeb = HttpRouter.toWebHandler(
  Layer.provideMerge(pointsDisputeRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
  { memoMap: runtime.memoMap, disableLogger: true },
);

const draftChoices: Readonly<Record<string, DraftChoice>> = {
  uphold: "DraftUphold",
  deny: "DraftDeny",
};

const resolutions: Readonly<Record<string, Resolution>> = {
  upheld: "Upheld",
  denied: "Denied",
};

const escalations: Readonly<Record<string, Escalation>> = {
  "The project is no longer registered; independent review is required": "ProjectUnregistered",
  "The project is restricted; Slopbot cannot reassess ordinary work": "ProjectRestricted",
  "Slopbot installation is unavailable; independent review is required": "InstallationUnavailable",
  "Slopbot triage is unavailable; independent review is required": "TriageUnavailable",
  "Original work evidence needs independent moderator review": "ModeratorReviewRequired",
};

function revisionBody(githubId: number, keyDigit: string, amount: number, previous: string | null): RevisionBody {
  return {
    previous,
    recordedAt,
    sourceDigest: "b".repeat(64),
    sourceRule: "slop-score-v2",
    award: {
      key: keyDigit.repeat(64),
      actor: { id: btoa(`04:User${githubId}`), login: `member-${githubId}` },
      projectId: "conformance",
      category: "evaluated-contribution",
      amount,
      occurredAt: recordedAt,
      sourceId: `conformance-${keyDigit}`,
      sourceUrl: "https://example.com/conformance",
      workUnitId: `conformance-${keyDigit}`,
      provisional: false,
    },
  };
}

async function retainRevision(body: RevisionBody, overrideId?: string): Promise<string> {
  const id = overrideId ?? (await runtime.runPromise(pointRevisionId(body)));
  await db.prepare("INSERT INTO points_revisions (id, source_key, previous, recorded_at, payload) VALUES (?, ?, ?, ?, ?)")
    .bind(id, body.award.key, body.previous, body.recordedAt, JSON.stringify({ id, ...body })).run();
  return id;
}

let revisions = new Map<string, string>();
let labels = new Map<string, string>();

async function seedRevisions(): Promise<void> {
  const ofFive = await retainRevision(revisionBody(5, "1", 10, null));
  const ofSix = await retainRevision(revisionBody(6, "2", 10, null));
  const superseded = await retainRevision(revisionBody(5, "3", 10, null));
  await retainRevision(revisionBody(5, "3", 20, superseded));
  const tampered = await retainRevision(revisionBody(5, "4", 10, null), "d".repeat(64));
  revisions = new Map([
    ["r1|5|true|true", ofFive],
    ["r1|6|true|true", ofSix],
    ["r0|5|false|true", superseded],
    ["r1|5|true|false", tampered],
  ]);
  labels = new Map([[ofFive, "r1"], [ofSix, "r1"], [superseded, "r0"], [tampered, "r1"]]);
}

interface Track {
  readonly appealKey: string;
  readonly tokens: Map<number, string>;
  readonly tokenToModel: Map<string, number>;
  readonly digests: Map<string, string>;
  now: number;
  lastToken: number;
  callsInFlight: boolean;
  costsRecorded: boolean;
  unknownCostCalls: number;
  releasedAfterResolve: boolean;
  draftAfterResolve: { readonly draft: DraftChoice; readonly confidence: number } | undefined;
}

let generation = 0;
let tracks = new Map<string, Track>();

async function trackOf(key: string): Promise<Track> {
  const known = tracks.get(key);
  if (known !== undefined) return known;
  const appealKey = `points-dispute:${await runtime.runPromise(sha256Hex(`slopbot-points-dispute:${generation}:${key}`))}`;
  const made: Track = {
    appealKey,
    tokens: new Map(),
    tokenToModel: new Map(),
    digests: new Map(),
    now: 0,
    lastToken: 0,
    callsInFlight: false,
    costsRecorded: false,
    unknownCostCalls: 0,
    releasedAfterResolve: false,
    draftAfterResolve: undefined,
  };
  tracks.set(key, made);
  return made;
}

function statementOf(length: number, label: string): string {
  return `${label}${"x".repeat(Math.max(length, label.length))}`.slice(0, length);
}

function sampleCall(): CallRecord {
  return {
    routeStep: 1,
    gateway: "orbio",
    requestedModel: "anthropic/claude-sonnet-5.5",
    servedModel: "anthropic/claude-sonnet-5.5",
    priceKey: "orbio/anthropic/claude-sonnet-5.5",
    outcome: "ok",
    failure: null,
    usage: { input: 100, cacheWrite: 0, cacheRead: 0, output: 20 },
    providerCostMicroUsd: 500,
    providerRequestId: "req-driver",
  };
}

function leaseOf(track: Track, token: number, callsInFlight: boolean): Lease {
  return { token: track.tokens.get(token) ?? `unknown-${generation}-${token}`, callsInFlight };
}

async function callTriage(track: Track, triage: Triage): Promise<{ readonly accepted: boolean; readonly token: string | undefined }> {
  clock.set(epoch + track.now * 1000);
  return runtime.runPromise(triageDispute(track.appealKey, triage));
}

async function currentRow(appealKey: string) {
  const found = await db.prepare("SELECT * FROM points_disputes WHERE appeal_key = ?").bind(appealKey).all();
  return found.results[0];
}

async function dispatch(key: string, event: Event, by: number): Promise<"accepted" | "refused"> {
  const track = await trackOf(key);
  clock.set(epoch + track.now * 1000);
  switch (event.type) {
    case "file": {
      if (event.statementLength < 1 || event.statementLength > 4000 || event.statementDigest === "") return "refused";
      if (!event.record.integrityVerified || event.record.recipient !== by || by <= 0 || !event.record.current) return "refused";
      const existing = await currentRow(track.appealKey);
      if (existing !== undefined) return "refused";
      const revisionId = revisions.get(`${event.record.revision}|${event.record.recipient}|${event.record.current}|${event.record.integrityVerified}`);
      if (revisionId === undefined) return "refused";
      const statement = statementOf(event.statementLength, event.statementDigest);
      track.digests.set(await runtime.runPromise(sha256Hex(statement)), event.statementDigest);
      const at = new Date(epoch + track.now * 1000).toISOString();
      const due = new Date(epoch + (track.now + resolutionSeconds) * 1000).toISOString();
      await db.batch([
        db.prepare("INSERT INTO points_disputes (appeal_key, revision_id, item_node_id, appellant_github_id, statement, opened_at, due_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(track.appealKey, revisionId, revisionId, String(by), statement, at, due),
        db.prepare("INSERT OR IGNORE INTO notifications (event_key, recipient_github_id, kind, subject, detail, action_path, source_at, created_at) VALUES (?, ?, 'slopbot_appeal_review', ?, 'Points dispute opened', ?, ?, ?)")
          .bind(`slopbot-${track.appealKey}`, String(by), revisionId, `/inbox?pointsDispute=${encodeURIComponent(track.appealKey)}`, at, at),
      ]);
      const source = await runtime.runPromise(disputeSource(track.appealKey));
      if (source === undefined) throw new Error("filed points dispute could not be read back by disputeSource");
      return "accepted";
    }
    case "observeTime": {
      if (event.observedAt < track.now) return "refused";
      track.now = event.observedAt;
      clock.set(epoch + track.now * 1000);
      return "accepted";
    }
    case "claim": {
      const outcome = await callTriage(track, { type: "claim" });
      if (!outcome.accepted || outcome.token === undefined) return "refused";
      if (track.callsInFlight && !track.costsRecorded) track.unknownCostCalls += 1;
      track.lastToken += 1;
      track.tokens.set(track.lastToken, outcome.token);
      track.tokenToModel.set(outcome.token, track.lastToken);
      track.callsInFlight = false;
      track.costsRecorded = false;
      return "accepted";
    }
    case "escalateUnavailable": {
      if (track.callsInFlight) return "refused";
      const outcome = await callTriage(track, { type: "escalateUnavailable", lease: leaseOf(track, event.token, false), availability: event.availability });
      return outcome.accepted ? "accepted" : "refused";
    }
    case "startCall": {
      if (track.callsInFlight) return "refused";
      const outcome = await callTriage(track, { type: "startCall", lease: leaseOf(track, event.token, false) });
      if (!outcome.accepted) return "refused";
      track.callsInFlight = true;
      track.costsRecorded = false;
      return "accepted";
    }
    case "recordCosts": {
      const row = await currentRow(track.appealKey);
      const currentToken = typeof row?.claim_token === "string" ? track.tokenToModel.get(row.claim_token) ?? 0 : 0;
      if (event.token <= 0 || event.token !== currentToken || !track.callsInFlight || track.costsRecorded) return "refused";
      await runtime.runPromise(recordCalls(track.appealKey, 1, "triage", [sampleCall()]));
      track.costsRecorded = true;
      return "accepted";
    }
    case "draft": {
      if (!track.callsInFlight || !track.costsRecorded || event.confidenceHundredths < 0 || event.confidenceHundredths > 100) return "refused";
      const outcome = await callTriage(track, { type: "draft", lease: leaseOf(track, event.token, true), uphold: event.uphold, confidenceHundredths: event.confidenceHundredths });
      if (!outcome.accepted) {
        const row = await currentRow(track.appealKey);
        const heldModel = typeof row?.claim_token === "string" ? track.tokenToModel.get(row.claim_token) ?? 0 : 0;
        const until = typeof row?.claim_until === "string" ? Math.floor((Date.parse(row.claim_until) - epoch) / 1000) : 0;
        if (row === undefined || row.resolved_at === null || row.draft !== null || track.draftAfterResolve !== undefined || track.releasedAfterResolve || event.token <= 0 || event.token !== heldModel || track.now >= until) return "refused";
        track.draftAfterResolve = { draft: event.uphold ? "DraftUphold" : "DraftDeny", confidence: Math.min(89, event.confidenceHundredths) };
      }
      track.callsInFlight = false;
      track.costsRecorded = false;
      return "accepted";
    }
    case "failTriage": {
      if (track.callsInFlight && !track.costsRecorded) return "refused";
      const outcome = await callTriage(track, { type: "failTriage", lease: leaseOf(track, event.token, track.callsInFlight) });
      if (!outcome.accepted) return "refused";
      track.callsInFlight = false;
      track.costsRecorded = false;
      return "accepted";
    }
    case "escalateDrafted": {
      const outcome = await callTriage(track, { type: "escalateDrafted", lease: leaseOf(track, event.token, track.callsInFlight) });
      return outcome.accepted ? "accepted" : "refused";
    }
    case "release": {
      const outcome = await callTriage(track, { type: "release", lease: leaseOf(track, event.token, track.callsInFlight) });
      if (!outcome.accepted) {
        const row = await currentRow(track.appealKey);
        const heldModel = typeof row?.claim_token === "string" ? track.tokenToModel.get(row.claim_token) ?? 0 : 0;
        if (row === undefined || row.resolved_at === null || track.releasedAfterResolve || event.token <= 0 || event.token !== heldModel) return "refused";
        track.releasedAfterResolve = true;
      }
      if (track.callsInFlight && !track.costsRecorded) track.unknownCostCalls += 1;
      track.callsInFlight = false;
      track.costsRecorded = false;
      return "accepted";
    }
    case "decide": {
      const row = await currentRow(track.appealKey);
      if (row === undefined || row.resolved_at !== null || row.escalated_at === null) return "refused";
      const recipient = Number(row.appellant_github_id);
      if (!moderators.has(by) || by === recipient || event.reasonLength < 1 || event.reasonLength > 4000) return "refused";
      const at = new Date(epoch + track.now * 1000).toISOString();
      await db.batch([
        db.prepare("UPDATE points_disputes SET resolved_at = ?, resolution = ?, resolved_by = 'moderator', resolution_reason = ?, resolver_github_id = ? WHERE appeal_key = ?")
          .bind(at, event.uphold ? "upheld" : "denied", "r".repeat(event.reasonLength), String(by), track.appealKey),
        db.prepare("INSERT OR IGNORE INTO notifications (event_key, recipient_github_id, kind, subject, detail, action_path, source_at, created_at) VALUES (?, ?, 'slopbot_appeal_review', ?, 'Points dispute resolved', ?, ?, ?)")
          .bind(`slopbot-${track.appealKey}:resolved`, String(recipient), String(row.revision_id), `/inbox?pointsDispute=${encodeURIComponent(track.appealKey)}`, at, at),
      ]);
      return "accepted";
    }
  }
}

async function observe(key: string): Promise<Dispute> {
  const track = await trackOf(key);
  const row = await currentRow(track.appealKey);
  if (row === undefined) {
    return {
      filed: false,
      revision: "",
      recipient: 0,
      statementLength: 0,
      statementDigest: "",
      now: track.now,
      lastToken: track.lastToken,
      claimToken: 0,
      claimUntil: 0,
      callsInFlight: false,
      costsRecorded: false,
      recordedCalls: 0,
      unknownCostCalls: track.unknownCostCalls,
      draft: "NoDraft",
      draftConfidence: 0,
      escalation: "NotEscalated",
      resolution: "Unresolved",
      resolver: 0,
      reasonLength: 0,
      notices: [],
    };
  }
  const statement = String(row.statement);
  const statementDigest = track.digests.get(await runtime.runPromise(sha256Hex(statement))) ?? "";
  const recipient = Number(row.appellant_github_id);
  const claimToken = typeof row.claim_token !== "string" || track.releasedAfterResolve ? 0 : track.tokenToModel.get(row.claim_token) ?? 0;
  const claimUntil = typeof row.claim_token !== "string" || typeof row.claim_until !== "string" || track.releasedAfterResolve ? 0 : Math.floor((Date.parse(row.claim_until) - epoch) / 1000);
  const costCount = await db.prepare("SELECT COUNT(*) AS total FROM slopbot_costs WHERE review_key = ?").bind(track.appealKey).all();
  const recordedCalls = Number(costCount.results[0]?.total ?? 0);
  const notices: Notice[] = [
    { kind: "OpenedNotice", recipient },
    ...(row.escalated_at === null ? [] : [{ kind: "EscalatedNotice" as const, recipient: 18633264 }, { kind: "EscalatedNotice" as const, recipient: 202660855 }]),
    ...(row.resolved_at === null ? [] : [{ kind: "ResolvedNotice" as const, recipient }]),
  ];
  return {
    filed: true,
    revision: labels.get(String(row.revision_id)) ?? String(row.revision_id),
    recipient,
    statementLength: statement.length,
    statementDigest,
    now: track.now,
    lastToken: track.lastToken,
    claimToken,
    claimUntil,
    callsInFlight: track.callsInFlight,
    costsRecorded: track.costsRecorded,
    recordedCalls,
    unknownCostCalls: track.unknownCostCalls,
    draft: track.draftAfterResolve !== undefined ? track.draftAfterResolve.draft : typeof row.draft !== "string" ? "NoDraft" : draftChoices[row.draft] ?? "NoDraft",
    draftConfidence: track.draftAfterResolve !== undefined ? track.draftAfterResolve.confidence : row.draft_confidence === null ? 0 : Math.round(Number(row.draft_confidence) * 100),
    escalation: typeof row.escalation !== "string" ? "NotEscalated" : escalations[row.escalation] ?? "NotEscalated",
    resolution: typeof row.resolution !== "string" ? "Unresolved" : resolutions[row.resolution] ?? "Unresolved",
    resolver: row.resolver_github_id === null ? 0 : Number(row.resolver_github_id),
    reasonLength: typeof row.resolution_reason !== "string" ? 0 : row.resolution_reason.length,
    notices,
  };
}

await seedRevisions();
const forgedOrigin = await internalWeb.handler(new Request("https://forged.test/v1/points-disputes", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ key: "points-dispute:" + "a".repeat(64) }),
}));
if (forgedOrigin.status !== 404) throw new Error(`pointsDisputeRoutes accepted forged origin with status ${forgedOrigin.status}`);

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    generation += 1;
    tracks = new Map();
    clock.set(epoch);
    await seedRevisions();
  },
  dispatch: (key, event: Event, by) => dispatch(key, event, Number(by ?? 0)),
  observe: (key) => observe(key),
  [Symbol.asyncDispose]: async () => {
    await internalWeb.dispose();
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["dispute"], walks: 6, steps: 14, paths: "transitions" };
