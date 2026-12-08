// spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"
import { createHash } from "node:crypto";
import { Effect, Layer, ManagedRuntime, Schema } from "effect";
import { HttpRouter } from "effect/http";
import { RegistryManifestsLive, RestrictionsLive } from "@repo/backend/ports";
import type { Fetcher } from "@repo/platform/bindings";
import { deploymentTier } from "@repo/platform/config";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { Caller, Unauthenticated } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { EnforcementRows } from "@repo/ports/security";
import { IntakeHealthLive } from "@repo/operations/live";
import type { SavedConsent } from "../../gen/backend__closureConsent.ts";
import type { Driver, Options } from "../../gen/contributor__evaluationRun.conformance.ts";
import type { EvaluationRuns, Event, MarkedRun, RunReply } from "../../gen/contributor__evaluationRun.ts";
import { RunCreated, traceApiOrigins } from "../../src/client/traces.vibe";
import { runRoutes } from "../../src/runs/routes.vibe";
import { contributorLifetimeSeconds } from "../../src/session/bearer.ts";
import { signToken, traceServices } from "../../src/session/tokens.vibe";
import { TraceObjects } from "../../src/traces/objects.vibe";

const initialNowMs = Date.parse("2026-12-01T00:00:00.000Z");
const apiOrigin = traceApiOrigins.production;
const sharedRepository = "org/shared-repo";
const policyRevision = "a".repeat(40);
const idempotencyPrefix = "eval-run-key-";
const authorGithubId = "8000101";
const authorLogin = "eval-author";
const decodeRunCreated = Schema.decodeUnknownSync(RunCreated);

function apiKeysFor(serverRun: string): { readonly idempotencyKey: string; readonly clientRunId: string } {
  const hash = createHash("sha256").update(serverRun).digest("hex");
  return {
    idempotencyKey: `${idempotencyPrefix}${hash.slice(0, 32)}`,
    clientRunId: `eval_run_${hash.slice(0, 24)}`,
  };
}

interface RecordedMeta {
  readonly serverRunId: string;
  readonly dbRevision: number;
  readonly modelRevision: number;
  readonly optIn: SavedConsent;
}

interface ObservedRow {
  readonly id: string;
  readonly serverRun: string;
  readonly project: number;
  readonly evaluation: boolean;
  readonly revision: number;
  readonly optIn: SavedConsent;
}

const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(initialNowMs);
const dbLayer = d1(db);

const dummyFetcher: Fetcher = { fetch: () => Promise.resolve(new Response("unused", { status: 404 })) };

const rolesLayer = Layer.orDie(rolesFrom({
  ADMIN_GITHUB_IDS: "",
  PROJECT_MODERATOR_GITHUB_IDS: "",
}));

const unreadEnforcement = (method: string) => Effect.die(new Error(`POST /api/v1/runs reads no enforcement ${method}`));

const enforcementRowsLayer = Layer.succeed(EnforcementRows, {
  scope: () => unreadEnforcement("scope"),
  decode: () => unreadEnforcement("decode"),
  writes: () => unreadEnforcement("writes"),
  generation: () => unreadEnforcement("generation"),
  restrictions: () => unreadEnforcement("restrictions"),
  recordedAt: () => Effect.succeed(undefined),
  reinstatement: () => unreadEnforcement("reinstatement"),
});

const restrictionsLayer = Layer.provide(RestrictionsLive, Layer.merge(dbLayer, enforcementRowsLayer));

const unusedObjectsLayer = Layer.succeed(TraceObjects, {
  store: () => Effect.die(new Error("TraceObjects.store is unused by POST /api/v1/runs")),
  read: () => Effect.die(new Error("TraceObjects.read is unused by POST /api/v1/runs")),
});

const registryManifestsLayer = Layer.provide(RegistryManifestsLive, dbLayer);

const authLayer = Layer.provideMerge(
  traceServices({
    TRACE_AUTH_SECRET: "evaluation-run-conformance-driver-secret-0123456789",
    SLOP_IDENTITY: dummyFetcher,
  }),
  Layer.mergeAll(rolesLayer, webCrypto),
);

const callerLayer = Layer.succeed(Caller, {
  current: () => Effect.fail(new Unauthenticated()),
});

const services = Layer.mergeAll(
  dbLayer,
  clock.layer,
  webCrypto,
  Layer.orDie(deploymentTier("production")),
  rolesLayer,
  callerLayer,
  authLayer,
  restrictionsLayer,
  registryManifestsLayer,
  unusedObjectsLayer,
  Layer.provide(IntakeHealthLive, dbLayer),
);

const runtime = ManagedRuntime.make(services);
const web = HttpRouter.toWebHandler(
  Layer.provideMerge(runRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
  { memoMap: runtime.memoMap, disableLogger: true },
);

let nowMs = initialNowMs;
let bearerToken = "";
let lastReply: RunReply = "NoRunReply";
const createdMeta = new Map<string, RecordedMeta>();
const keyToServerRun = new Map<string, string>();
const projectDbRevision = new Map<string, number>();
const dbToModelRevision = new Map<string, number>();
let observedHistory: ObservedRow[] = [];

function tickMs(): number {
  nowMs += 1_000;
  clock.set(nowMs);
  return nowMs;
}

async function issueBearer(): Promise<string> {
  const issuedAt = Math.floor(initialNowMs / 1000);
  return runtime.runPromise(signToken({
    githubId: authorGithubId,
    githubLogin: authorLogin,
    roles: ["contributor"],
    issuedAt,
    expiresAt: issuedAt + contributorLifetimeSeconds,
    tokenId: "eval_driver_token_0001",
  }));
}

function manifestFor(projectId: string, saved: SavedConsent): string {
  const slopbot = saved === "Enabled"
    ? { evaluationRuns: true }
    : saved === "Disabled"
      ? { evaluationRuns: false }
      : {};
  return JSON.stringify({
    id: projectId,
    slug: projectId,
    name: projectId,
    status: "active",
    listingTier: "verified",
    slopbot,
  });
}

async function syncProjectConsent(project: number, modelRevision: number, saved: SavedConsent, at: string): Promise<number> {
  const projectId = `p${project}`;
  const prevDbRev = projectDbRevision.get(projectId) ?? 0;
  const nextDbRev = prevDbRev + 1;
  const manifest = manifestFor(projectId, saved);
  const digest = await runtime.runPromise(sha256Hex(manifest));
  if (prevDbRev === 0) {
    await db.batch([
      db.prepare(
        "INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'Registered', ?)",
      ).bind(projectId, nextDbRev, manifest, digest, at),
      db.prepare(
        "INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES (?, 'active', ?, ?, ?, ?, ?)",
      ).bind(projectId, nextDbRev, manifest, digest, at, at),
    ]);
  } else {
    await db.batch([
      db.prepare(
        "INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, ?, ?, ?, 'Updated', ?)",
      ).bind(projectId, nextDbRev, manifest, digest, at),
      db.prepare(
        "UPDATE projects SET revision = ?, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?",
      ).bind(nextDbRev, manifest, digest, at, projectId),
    ]);
  }
  projectDbRevision.set(projectId, nextDbRev);
  dbToModelRevision.set(`${projectId}:${nextDbRev}`, modelRevision);
  return nextDbRev;
}

function parseErrorCode(raw: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && "error" in parsed && typeof parsed.error === "string"
      ? parsed.error
      : undefined;
  } catch {
    return undefined;
  }
}

async function dispatch(
  event: Event,
  extraFields?: Readonly<Record<string, unknown>>,
): Promise<"accepted" | "refused"> {
  if (event.serverRun === "" || event.project <= 0 || event.revision <= 0) {
    return "refused";
  }

  const at = new Date(tickMs()).toISOString();
  const dbRevision = await syncProjectConsent(event.project, event.revision, event.saved, at);

  const projectId = `p${event.project}`;
  const { idempotencyKey, clientRunId } = apiKeysFor(event.serverRun);
  keyToServerRun.set(idempotencyKey, event.serverRun);
  const requestBody: Record<string, unknown> = {
    ...extraFields,
    clientRunId,
    projectId,
    repository: sharedRepository,
    projectPolicyRevision: policyRevision,
    provider: "anthropic",
    model: "claude-opus-4-5",
    client: "claude-code",
    clientVersion: "1.0.0",
    evaluation: event.evaluation,
  };
  const response = await web.handler(new Request(`${apiOrigin}/api/v1/runs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${bearerToken}`,
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify(requestBody),
  }));

  if (response.status === 201) {
    const body = decodeRunCreated(await response.json());
    if (body.clientRunId !== clientRunId || body.state !== "awaiting_trace") {
      throw new Error(`unexpected 201 createRun payload: ${JSON.stringify(body)}`);
    }
    createdMeta.set(event.serverRun, {
      serverRunId: body.serverRunId,
      dbRevision,
      modelRevision: event.revision,
      optIn: event.saved,
    });
    lastReply = "RunCreated";
    return "accepted";
  }

  if (response.status === 200) {
    const body = decodeRunCreated(await response.json());
    const prior = createdMeta.get(event.serverRun);
    if (prior === undefined || body.serverRunId !== prior.serverRunId) {
      throw new Error(`200 RunExisting returned serverRunId=${body.serverRunId}, expected ${String(prior?.serverRunId)}`);
    }
    lastReply = "RunExisting";
    return "accepted";
  }

  const raw = await response.text();
  const code = parseErrorCode(raw);

  if (response.status === 409 && code === "evaluation_not_accepted") {
    lastReply = "RefusedNotOptedIn";
    return "accepted";
  }

  if (response.status === 409 && code === "idempotency_conflict") {
    lastReply = "RefusedMismatch";
    return "accepted";
  }

  throw new Error(`POST /api/v1/runs returned unexpected status ${response.status} (${String(code)}): ${raw}`);
}

async function observe(): Promise<EvaluationRuns> {
  const found = await db.prepare(
    `SELECT r.id, r.create_idempotency_key, r.project_id, r.github_user_id,
            m.project_revision AS mark_revision, m.github_user_id AS mark_user, m.project_id AS mark_project
     FROM trace_runs r
     LEFT JOIN evaluation_runs m ON m.run_id = r.id
     ORDER BY r.rowid ASC`,
  ).all();

  const currentRows: ObservedRow[] = found.results.map((row) => {
    const id = String(row.id);
    const rawKey = String(row.create_idempotency_key);
    const serverRun = keyToServerRun.get(rawKey);
    if (serverRun === undefined) {
      throw new Error(`observed trace_run ${id} with unknown idempotency key ${rawKey}`);
    }
    const projectId = String(row.project_id);
    const project = Number(projectId.slice(1));
    const evaluation = row.mark_revision !== null && row.mark_revision !== undefined;
    const meta = createdMeta.get(serverRun);
    if (meta === undefined || meta.serverRunId !== id) {
      throw new Error(`observed unexpected trace_run ${id} (${serverRun})`);
    }
    if (evaluation) {
      if (String(row.mark_user) !== String(row.github_user_id) || String(row.mark_project) !== projectId) {
        throw new Error(`evaluation_runs row for ${id} mismatched trace_runs identity`);
      }
      const markRevision = Number(row.mark_revision);
      if (markRevision !== meta.dbRevision) {
        throw new Error(`evaluation_runs project_revision=${markRevision} disagreed with accepted dbRevision=${meta.dbRevision}`);
      }
      const mappedModelRevision = dbToModelRevision.get(`${projectId}:${markRevision}`);
      if (mappedModelRevision === undefined) {
        throw new Error(`evaluation_runs project_revision=${markRevision} has no mapped model revision`);
      }
      return { id, serverRun, project, evaluation: true, revision: mappedModelRevision, optIn: meta.optIn };
    }
    return { id, serverRun, project, evaluation: false, revision: meta.modelRevision, optIn: meta.optIn };
  });

  if (currentRows.length < observedHistory.length) {
    throw new Error(`trace_runs shrank from ${observedHistory.length} to ${currentRows.length}`);
  }
  for (let index = 0; index < observedHistory.length; index += 1) {
    const prev = observedHistory[index];
    const got = currentRows[index];
    if (
      got.id !== prev.id
      || got.serverRun !== prev.serverRun
      || got.project !== prev.project
      || got.evaluation !== prev.evaluation
      || got.revision !== prev.revision
      || got.optIn !== prev.optIn
    ) {
      throw new Error(`recorded run[${index}] (${prev.id}) was mutated after creation`);
    }
  }
  observedHistory = currentRows;

  const runs: MarkedRun[] = currentRows.map(({ serverRun, project, evaluation, revision, optIn }) => ({
    serverRun,
    project,
    evaluation,
    revision,
    optIn,
  }));

  return { runs, reply: lastReply };
}

function isSavedConsent(value: unknown): value is SavedConsent {
  return value === "Absent" || value === "Disabled" || value === "Enabled";
}

const knownEventKeys = new Set(["type", "serverRun", "project", "evaluation", "saved", "revision"]);

function extractExtraFields(fields: Readonly<Record<string, unknown>>): Record<string, unknown> | undefined {
  let extras: Record<string, unknown> | undefined;
  for (const [key, value] of Object.entries(fields)) {
    if (!knownEventKeys.has(key) && key !== "__proto__") {
      extras ??= {};
      extras[key] = value;
    }
  }
  return extras;
}

async function receive(raw: unknown): Promise<"accepted" | "refused"> {
  if (typeof raw !== "object" || raw === null) {
    const response = await web.handler(new Request(`${apiOrigin}/api/v1/runs`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${bearerToken}`,
        "idempotency-key": `${idempotencyPrefix}malformed-probe-0001`,
      },
      body: JSON.stringify(raw ?? null),
    }));
    if (response.status !== 400) {
      throw new Error(`expected 400 for malformed raw body, observed ${response.status}: ${await response.text()}`);
    }
    return "refused";
  }
  const fields = raw as Readonly<Record<string, unknown>>;
  const type = fields.type;
  const serverRun = fields.serverRun;
  const project = fields.project;
  const evaluation = fields.evaluation;
  const saved = fields.saved;
  const revision = fields.revision;
  if (
    type === "createRun"
    && typeof serverRun === "string"
    && typeof project === "number"
    && Number.isSafeInteger(project)
    && typeof evaluation === "boolean"
    && isSavedConsent(saved)
    && typeof revision === "number"
    && Number.isSafeInteger(revision)
  ) {
    return dispatch(
      { type: "createRun", serverRun, project, evaluation, saved, revision },
      extractExtraFields(fields),
    );
  }
  const response = await web.handler(new Request(`${apiOrigin}/api/v1/runs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${bearerToken}`,
      "idempotency-key": `${idempotencyPrefix}malformed-probe-0002`,
    },
    body: JSON.stringify({
      clientRunId: "eval_run_malformed_probe_0001",
      projectId: "p1",
      repository: sharedRepository,
      projectPolicyRevision: policyRevision,
      provider: "anthropic",
      model: "claude-opus-4-5",
      client: "claude-code",
      clientVersion: "1.0.0",
      evaluation: typeof evaluation === "boolean" ? "not-a-boolean" : (evaluation ?? "not-a-boolean"),
    }),
  }));
  if (response.status !== 400) {
    throw new Error(`expected 400 for malformed createRun payload, observed ${response.status}: ${await response.text()}`);
  }
  return "refused";
}

bearerToken = await issueBearer();

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    nowMs = initialNowMs;
    clock.set(initialNowMs);
    lastReply = "NoRunReply";
    createdMeta.clear();
    keyToServerRun.clear();
    projectDbRevision.clear();
    dbToModelRevision.clear();
    observedHistory = [];
    bearerToken = await issueBearer();
  },
  dispatch: (_key, event: Event) => dispatch(event),
  receive: (_key, raw: unknown) => receive(raw),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await web.dispose();
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["evaluationRun"], walks: 15, steps: 20 };
