// spec/contributor/traceServer.md, "Progress events are the owner's agent-source records, idempotent by key and refused once finalized"
import { Effect, Layer, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { describe, expect, it } from "vitest";
import { deploymentTier } from "@repo/platform/config";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { Caller, Unauthenticated } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { RegistryManifestsLive, RestrictionsLive } from "@repo/backend/ports";
import { IntakeHealthLive } from "@repo/operations/live";
import { EnforcementRows } from "@repo/ports/security";
import { runRoutes } from "../src/runs/routes.vibe";
import { signToken, traceServices } from "../src/session/tokens.vibe";
import { TraceObjects } from "../src/traces/objects.vibe";

const origin = "http://localhost:8787";
const secret = "trace-auth-secret-for-atomic-terms-test-0001";
const author = { githubId: "7101", login: "trace-author" } as const;
const other = { githubId: "7102", login: "trace-other" } as const;
const digestA = "a".repeat(64);
const digestB = "b".repeat(64);

const runBody = (clientRunId: string) => ({
  clientRunId,
  projectId: "relay",
  repository: "relay-org/relay",
  projectPolicyRevision: "c".repeat(40),
  provider: "anthropic",
  model: "claude-opus-4-1",
  client: "claude-code",
  clientVersion: "2.0.0",
});

const unread = (method: string) => Effect.die(new Error(`unexpected enforcement read: ${method}`));

const unrecorded = Layer.succeed(EnforcementRows, {
  scope: () => unread("scope"),
  decode: () => unread("decode"),
  writes: () => unread("writes"),
  generation: () => unread("generation"),
  restrictions: () => unread("restrictions"),
  recordedAt: () => Effect.succeed(undefined),
  reinstatement: () => unread("reinstatement"),
});

const unusedIdentity = {
  fetch: () => Promise.reject(new Error("identity service should not be called")),
};

const unusedObjects = Layer.succeed(TraceObjects, {
  store: () => Effect.succeed(true),
  read: () => Effect.succeed(undefined),
});

const noCaller = Layer.succeed(Caller, {
  current: () => Effect.fail(new Unauthenticated()),
});

function createHarness() {
  const memory = openMemoryD1(readMigrations());
  const dbLayer = d1(memory.database);
  const roleVars = { ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "", OPERATOR_GITHUB_IDS: "" };
  const auth = Layer.provide(
    traceServices({ TRACE_AUTH_SECRET: secret, SLOP_IDENTITY: unusedIdentity }),
    Layer.merge(rolesFrom(roleVars), webCrypto),
  );
  const services = Layer.mergeAll(
    dbLayer,
    webCrypto,
    deploymentTier("local"),
    noCaller,
    auth,
    unusedObjects,
    Layer.provide(RestrictionsLive, Layer.merge(dbLayer, unrecorded)),
    Layer.provide(IntakeHealthLive, dbLayer),
    Layer.provide(RegistryManifestsLive, dbLayer),
  );
  const runtime = ManagedRuntime.make(services);
  const web = HttpRouter.toWebHandler(
    Layer.provideMerge(runRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
    { memoMap: runtime.memoMap, disableLogger: true },
  );
  const tokenFor = (member: { readonly githubId: string; readonly login: string }) => {
    const issuedAt = Math.floor(Date.now() / 1000);
    return runtime.runPromise(
      signToken({
        githubId: member.githubId,
        githubLogin: member.login,
        roles: ["contributor"],
        issuedAt,
        expiresAt: issuedAt + 600,
        tokenId: `tok-${member.githubId}-000000000000`,
      }),
    );
  };
  const post = async (path: string, token: string, key: string, body: unknown) => {
    const response = await web.handler(
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  const termsOf = async (runId: string) => {
    const found = (await memory.database.prepare("SELECT terms_version FROM trace_runs WHERE id = ?").bind(runId).all()).results[0] as
      | { readonly terms_version: string | null }
      | undefined;
    return found?.terms_version;
  };
  const intentCount = async (runId: string, key: string) => {
    const found = (
      await memory.database
        .prepare("SELECT count(*) AS count FROM trace_upload_intents WHERE run_id = ? AND idempotency_key = ?")
        .bind(runId, key)
        .all()
    ).results[0] as { readonly count: number } | undefined;
    return found?.count ?? 0;
  };
  const close = async () => {
    await web.dispose();
    await runtime.dispose();
    memory.close();
  };
  return { memory, tokenFor, post, termsOf, intentCount, close };
}

describe("progress event retry body conflict", () => {
  it("conflicts when a retry under the same key changes githubUrl or headSha", async () => {
    const site = createHarness();
    try {
      const token = await site.tokenFor(author);
      const run = await site.post("/api/v1/runs", token, "create-event-run-0001", runBody("run_01JEVENTBODY00000000000001"));
      expect(run.status).toBe(201);
      const runId = String(run.body.serverRunId);
      const occurredAt = new Date(Date.now() - 60_000).toISOString();
      const body = {
        kind: "pull_request_opened",
        occurredAt,
        source: "agent",
        githubObjectId: "PR_eventBodyConflict1",
        githubUrl: "https://github.com/relay-org/relay/pull/41",
        headSha: "a".repeat(40),
      };
      const first = await site.post(`/api/v1/runs/${runId}/events`, token, "event-body-key-000001", body);
      const exactRetry = await site.post(`/api/v1/runs/${runId}/events`, token, "event-body-key-000001", body);
      const urlRetry = await site.post(`/api/v1/runs/${runId}/events`, token, "event-body-key-000001", {
        ...body,
        githubUrl: "https://github.com/relay-org/relay/pull/42",
      });
      const headRetry = await site.post(`/api/v1/runs/${runId}/events`, token, "event-body-key-000001", {
        ...body,
        headSha: "b".repeat(40),
      });
      expect(first.status).toBe(201);
      expect(exactRetry.status).toBe(200);
      expect(exactRetry.body.eventId).toBe(first.body.eventId);
      expect([urlRetry.status, urlRetry.body.error]).toEqual([409, "idempotency_conflict"]);
      expect([headRetry.status, headRetry.body.error]).toEqual([409, "idempotency_conflict"]);
    } finally {
      await site.close();
    }
  });
});
