// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/backend/sponsorProgrammes.md, "The project owner can never withdraw or redirect a sponsor's balance"; spec/backend/sponsorProgrammes.md, "Only an out-of-rotation project unlocks a sponsor reallocation or refund intent"
import { Layer, ManagedRuntime, Schema } from "effect";
import { HttpRouter } from "effect/http";
import type { Fetcher } from "@repo/platform/bindings";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/backend__sponsorProgrammes.conformance.ts";
import type { Event, IntentKind, SponsorActor, SponsorProgramme } from "../../gen/backend__sponsorProgrammes.ts";
import { accountSettings } from "../../src/accounts/routes/admission.vibe";
import { CallerLive } from "../../src/caller/live.vibe";
import { SponsorProgrammeDetailAnswer, type SponsorProgrammeReceipt, type SponsorReceiptKind } from "../../src/client/sponsors.vibe";
import { sessionCookie } from "../../src/session.vibe";
import { SponsorProgrammeRoutes } from "../../src/sponsors/routes.vibe";
import { SPONSOR_PROGRAMME_TERMS } from "../../src/sponsors/terms.ts";

const initialNowMs = Date.parse("2026-12-01T00:00:00.000Z");
const siteOrigin = "https://slop.cash";
const programmeId = "prog-sponsor-conformance";
const primaryProjectId = "proj-a";
const secondaryProjectId = "proj-b";
const sampleRulesUrl = "https://sponsor.example/rules.md";
const sampleRulesSha = "a".repeat(64);
const decodeDetail = Schema.decodeUnknownSync(SponsorProgrammeDetailAnswer);

interface ActorIdentity {
  readonly actorId: string;
  readonly githubId: string;
  readonly login: string;
}

interface ExpectedReceipt {
  readonly kind: SponsorReceiptKind;
  readonly month: string | null;
  readonly amountMinor: string;
  readonly targetProjectId: string | null;
}

const actors: Readonly<Record<SponsorActor, ActorIdentity>> = {
  Sponsor: { actorId: "sponsor-1", githubId: "202", login: "sponsor-1" },
  ProjectOwner: { actorId: "owner-1", githubId: "101", login: "owner-1" },
  Settlement: { actorId: "settlement-1", githubId: "7", login: "settlement-1" },
  BacklogMonitor: { actorId: "backlog-monitor", githubId: "303", login: "backlog-monitor" },
};

const secondaryOwner: ActorIdentity = { actorId: "owner-2", githubId: "102", login: "owner-2" };

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(initialNowMs);

const rolesLayer = Layer.orDie(rolesFrom({
  ADMIN_GITHUB_IDS: `${actors.Settlement.githubId},${actors.ProjectOwner.githubId}`,
  PROJECT_MODERATOR_GITHUB_IDS: "",
}));

const dummyFetcher: Fetcher = { fetch: () => Promise.resolve(new Response("unused", { status: 404 })) };

const settings = Layer.provideMerge(
  Layer.orDie(accountSettings({
    SLOP_ENVIRONMENT: "production",
    TRACE_AUTH_SECRET: "sponsor-programmes-conformance-driver-secret-0123456789",
    SLOP_IDENTITY: dummyFetcher,
  })),
  webCrypto,
);

const baseServices = Layer.mergeAll(d1(db), clock.layer, rolesLayer, settings);
const services = Layer.provideMerge(CallerLive, baseServices);
const runtime = ManagedRuntime.make(services);
const web = HttpRouter.toWebHandler(
  Layer.provideMerge(SponsorProgrammeRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
  { memoMap: runtime.memoMap, disableLogger: true },
);

let nowMs = initialNowMs;
let reqSeq = 0;
const sessionTokens = new Map<SponsorActor, string>();
let expectedReceipts: ExpectedReceipt[] = [];
let observedReceipts: SponsorProgrammeReceipt[] = [];

function tickMs(): number {
  nowMs += 1_000;
  clock.set(nowMs);
  return nowMs;
}

function projectManifest(projectId: string, owner: ActorIdentity): string {
  return JSON.stringify({
    id: projectId,
    slug: projectId,
    name: projectId,
    status: "active",
    listingTier: "verified",
    steward: {
      displayName: owner.login,
      kind: "individual",
      website: null,
      github: {
        actorId: owner.githubId,
        login: owner.login,
        nodeId: `U_${owner.login}`,
        profileUrl: `https://github.com/${owner.login}`,
        type: "User",
      },
    },
    reward: {
      kind: "monthly-pool",
      monthlyCapMinor: "1000000000",
    },
  });
}

async function seedProject(projectId: string, owner: ActorIdentity, at: string): Promise<void> {
  const manifest = projectManifest(projectId, owner);
  const digest = await runtime.runPromise(sha256Hex(manifest));
  await db.batch([
    db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 1, ?, ?, 'Registered', ?)")
      .bind(projectId, manifest, digest, at),
    db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', 1, ?, ?, ?, ?)")
      .bind(projectId, manifest, digest, at, at),
  ]);
}

async function seedActorsAndProjects(): Promise<void> {
  const at = new Date(initialNowMs).toISOString();
  sessionTokens.clear();
  for (const [role, identity] of Object.entries(actors) as ReadonlyArray<readonly [SponsorActor, ActorIdentity]>) {
    const token = `sp_${identity.actorId}_${++reqSeq}`.padEnd(48, "s");
    const tokenHash = await runtime.runPromise(sha256Hex(token));
    await db.batch([
      db.prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
        .bind(identity.actorId, identity.githubId, identity.login, at),
      db.prepare("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00.000Z')")
        .bind(tokenHash, identity.actorId),
    ]);
    sessionTokens.set(role, token);
  }
  await db.prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public, welcome) VALUES (?, ?, ?, ?, 1, 5)")
    .bind(secondaryOwner.actorId, secondaryOwner.githubId, secondaryOwner.login, at).run();
  await seedProject(primaryProjectId, actors.ProjectOwner, at);
  await seedProject(secondaryProjectId, secondaryOwner, at);
}

async function getRoute(path: string): Promise<Response> {
  return web.handler(new Request(`${siteOrigin}${path}`, {
    method: "GET",
    headers: { "cf-connecting-ip": `198.51.100.${(reqSeq++ % 250) + 1}` },
  }));
}

async function postRoute(path: string, body: unknown, actor?: SponsorActor): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: siteOrigin,
    "cf-connecting-ip": `198.51.100.${(reqSeq++ % 250) + 1}`,
  };
  if (actor !== undefined) {
    const token = sessionTokens.get(actor);
    if (token !== undefined) headers.cookie = `${sessionCookie}=${token}`;
  }
  return web.handler(new Request(`${siteOrigin}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  }));
}

async function fetchDetail(): Promise<SponsorProgrammeDetailAnswer> {
  const response = await getRoute(`/api/v1/sponsor-programmes/${programmeId}`);
  if (response.status !== 200) {
    throw new Error(`GET /api/v1/sponsor-programmes/${programmeId} returned ${response.status}: ${await response.text()}`);
  }
  return decodeDetail(await response.json());
}

async function openInitialProgramme(): Promise<void> {
  const response = await postRoute("/api/v1/sponsor-programmes", {
    id: programmeId,
    projectId: primaryProjectId,
    sponsorName: "Conformance Sponsor",
    sponsorWebsite: "https://sponsor.example",
    startMonth: "2026-12",
    months: 3,
    monthlyBudgetMinor: "5000000000",
    asset: "USDC",
    network: "base",
    rulesUrl: sampleRulesUrl,
    rulesSha256: sampleRulesSha,
    termsVersion: SPONSOR_PROGRAMME_TERMS.version,
    termsSha256: SPONSOR_PROGRAMME_TERMS.sha256,
  }, "Sponsor");
  if (response.status !== 201) {
    throw new Error(`initial programme creation returned ${response.status}: ${await response.text()}`);
  }
  expectedReceipts = [{ kind: "terms_signed", month: "2026-12", amountMinor: "0", targetProjectId: null }];
  observedReceipts = [];
}

function asActor(by: unknown): SponsorActor | undefined {
  return by === "Sponsor" || by === "ProjectOwner" || by === "Settlement" || by === "BacklogMonitor" ? by : undefined;
}

async function classifyResponse(response: Response, acceptedStatus: number, actor: SponsorActor): Promise<"accepted" | "refused"> {
  if (response.status === acceptedStatus) return "accepted";
  if (response.status === 401) {
    throw new Error(`authenticated ${actor} request was rejected with 401: ${await response.text()}`);
  }
  if (actor === "ProjectOwner") {
    const raw = await response.text();
    let code: unknown;
    try {
      const parsed: unknown = JSON.parse(raw);
      code = typeof parsed === "object" && parsed !== null && "error" in parsed ? parsed.error : undefined;
    } catch {
      code = undefined;
    }
    if (response.status !== 403 || code !== "sponsor_balance_protected") {
      throw new Error(`expected 403 sponsor_balance_protected for ProjectOwner, observed ${response.status}: ${raw}`);
    }
    return "refused";
  }
  if (response.status >= 400 && response.status < 500) return "refused";
  throw new Error(`sponsor programme route returned unexpected status ${response.status}: ${await response.text()}`);
}

function assertReceiptsMatch(actual: SponsorProgrammeDetailAnswer["receipts"]): void {
  if (actual.length !== expectedReceipts.length) {
    throw new Error(`expected ${expectedReceipts.length} receipts, observed ${actual.length}`);
  }
  for (let index = 0; index < expectedReceipts.length; index += 1) {
    const want = expectedReceipts[index];
    const got = actual[index];
    if (
      got.kind !== want.kind
      || got.month !== want.month
      || got.amountMinor !== want.amountMinor
      || got.targetProjectId !== want.targetProjectId
    ) {
      throw new Error(
        `receipt[${index}] mismatch: expected ${want.kind}/${String(want.month)}/${want.amountMinor}/${String(want.targetProjectId)}, observed ${got.kind}/${String(got.month)}/${got.amountMinor}/${String(got.targetProjectId)}`,
      );
    }
    const prev = observedReceipts[index];
    if (prev !== undefined) {
      if (
        got.id !== prev.id
        || got.programmeId !== prev.programmeId
        || got.kind !== prev.kind
        || got.month !== prev.month
        || got.amountMinor !== prev.amountMinor
        || got.targetProjectId !== prev.targetProjectId
        || got.txHash !== prev.txHash
        || got.note !== prev.note
        || got.recordedAt !== prev.recordedAt
      ) {
        throw new Error(`published receipt[${index}] (${prev.id}) was mutated after publication`);
      }
    } else {
      observedReceipts.push(got);
    }
  }
}

async function dispatch(event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const actor = asActor(by);
  if (actor === undefined) return "refused";

  switch (event.type) {
    case "deposit": {
      tickMs();
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/deposits`, {
        amountMinor: String(event.amount),
        month: "2026-12",
      }, actor);
      const outcome = await classifyResponse(response, 201, actor);
      if (outcome === "accepted") {
        expectedReceipts.push({ kind: "deposit", month: "2026-12", amountMinor: String(event.amount), targetProjectId: null });
      }
      return outcome;
    }
    case "recordMonthlyPayout": {
      tickMs();
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/payouts`, {
        amountMinor: String(event.amount),
        month: "2026-12",
      }, actor);
      const outcome = await classifyResponse(response, 201, actor);
      if (outcome === "accepted") {
        expectedReceipts.push({ kind: "monthly_payout", month: "2026-12", amountMinor: String(event.amount), targetProjectId: null });
      }
      return outcome;
    }
    case "observeRotation": {
      if (actor !== "BacklogMonitor") return "refused";
      const before = await fetchDetail();
      if (event.out === before.programme.outOfRotation) return "refused";
      const observedIso = new Date(tickMs()).toISOString();
      await db.prepare("DELETE FROM repository_merge_activity WHERE project_id = ?").bind(primaryProjectId).run();
      if (event.out) {
        await db.prepare(
          "INSERT INTO repository_merge_activity (project_id, repository, observed_at, attempted_at, failure, waiting_outside, waiting_capped, merged_outside_30d, last_merged_at) VALUES (?, ?, ?, ?, NULL, 55, 0, 0, NULL)",
        ).bind(primaryProjectId, `${actors.ProjectOwner.login}/${primaryProjectId}`, observedIso, observedIso).run();
      } else {
        await db.prepare(
          "INSERT INTO repository_merge_activity (project_id, repository, observed_at, attempted_at, failure, waiting_outside, waiting_capped, merged_outside_30d, last_merged_at) VALUES (?, ?, ?, ?, NULL, 0, 0, 1, ?)",
        ).bind(primaryProjectId, `${actors.ProjectOwner.login}/${primaryProjectId}`, observedIso, observedIso, observedIso).run();
      }
      const after = await fetchDetail();
      if (after.programme.outOfRotation !== event.out) {
        throw new Error(`expected outOfRotation=${event.out} after backlog sync, observed ${after.programme.outOfRotation}`);
      }
      if (event.out) {
        expectedReceipts.push({ kind: "out_of_rotation", month: null, amountMinor: "0", targetProjectId: null });
      }
      return "accepted";
    }
    case "requestReallocate": {
      tickMs();
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/intents`, {
        kind: "reallocate",
        amountMinor: String(event.amount),
        targetProjectId: event.targetProject,
      }, actor);
      const outcome = await classifyResponse(response, 201, actor);
      if (outcome === "accepted") {
        expectedReceipts.push({ kind: "reallocation_intent", month: null, amountMinor: String(event.amount), targetProjectId: event.targetProject });
      }
      return outcome;
    }
    case "requestRefund": {
      tickMs();
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/intents`, {
        kind: "refund",
        amountMinor: String(event.amount),
      }, actor);
      const outcome = await classifyResponse(response, 201, actor);
      if (outcome === "accepted") {
        expectedReceipts.push({ kind: "refund_intent", month: null, amountMinor: String(event.amount), targetProjectId: null });
      }
      return outcome;
    }
    case "cancelIntent": {
      tickMs();
      const detail = await fetchDetail();
      const pending = detail.intents.find((intent) => intent.status === "pending");
      const intentId = pending?.id ?? "int-none";
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/intents/${intentId}/cancel`, {}, actor);
      return classifyResponse(response, 200, actor);
    }
    case "executeIntent": {
      tickMs();
      const detail = await fetchDetail();
      const pending = detail.intents.find((intent) => intent.status === "pending");
      const intentId = pending?.id ?? "int-none";
      const response = await postRoute(`/api/v1/sponsor-programmes/${programmeId}/intents/${intentId}/execute`, {}, actor);
      const outcome = await classifyResponse(response, 200, actor);
      if (outcome === "accepted" && pending !== undefined) {
        expectedReceipts.push({
          kind: pending.kind === "reallocate" ? "reallocation_executed" : "refund_executed",
          month: null,
          amountMinor: pending.amountMinor,
          targetProjectId: pending.targetProjectId,
        });
      }
      return outcome;
    }
  }
}

async function observe(): Promise<SponsorProgramme> {
  const detail = await fetchDetail();
  const { programme, receipts, intents } = detail;
  assertReceiptsMatch(receipts);
  if (programme.sponsorGithubId !== actors.Sponsor.githubId) {
    throw new Error(`expected sponsorGithubId=${actors.Sponsor.githubId}, observed ${programme.sponsorGithubId}`);
  }
  const deposited = Number(programme.depositedMinor);
  const spent = Number(programme.spentMinor);
  const reallocated = Number(programme.reallocatedMinor);
  const refunded = Number(programme.refundedMinor);
  const expectedAvailable = deposited - spent - reallocated - refunded;
  if (programme.availableMinor !== String(expectedAvailable)) {
    throw new Error(`expected availableMinor=${expectedAvailable}, observed ${programme.availableMinor}`);
  }
  const ownerRows = await db.prepare("SELECT json_extract(manifest, '$.steward.github.login') AS owner_login FROM projects WHERE id = ?")
    .bind(programme.projectId)
    .all();
  const ownerLogin = ownerRows.results[0]?.owner_login;
  const pending = intents.find((intent) => intent.status === "pending");
  const pendingIntentKind: IntentKind = pending === undefined
    ? "IntentNone"
    : pending.kind === "reallocate"
      ? "IntentReallocate"
      : "IntentRefund";
  return {
    projectId: programme.projectId,
    sponsorId: programme.sponsorLogin,
    ownerId: typeof ownerLogin === "string" ? ownerLogin : "",
    months: programme.months,
    feeBasisPoints: programme.feeBasisPoints,
    rulesDigestRecorded: programme.rulesUrl === sampleRulesUrl && programme.rulesSha256 === sampleRulesSha,
    termsAccepted: programme.termsVersion === SPONSOR_PROGRAMME_TERMS.version
      && programme.termsSha256 === SPONSOR_PROGRAMME_TERMS.sha256
      && programme.termsAcceptedAt !== "",
    deposited,
    spent,
    reallocated,
    refunded,
    outOfRotation: programme.outOfRotation,
    pendingIntentKind,
    pendingIntentAmount: pending === undefined ? 0 : Number(pending.amountMinor),
    pendingTargetProject: pending?.targetProjectId ?? "",
    receiptCount: receipts.length,
  };
}

await seedActorsAndProjects();
await openInitialProgramme();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    nowMs = initialNowMs;
    clock.set(initialNowMs);
    await seedActorsAndProjects();
    await openInitialProgramme();
  },
  dispatch: (_key, event: Event, by) => dispatch(event, by),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await web.dispose();
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["sponsorProgrammes"], walks: 15, steps: 20 };
