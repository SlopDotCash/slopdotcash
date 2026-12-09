// spec/contributor/traceServer.md, "An upload intent is a five-minute one-time capability that only its exact retry renews"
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

describe("trace-intents atomic terms_version stamping", () => {
  it("does not stamp terms_version when an upload intent is refused for idempotency or trace conflict, allowing a subsequent valid v4 intent", async () => {
    const site = createHarness();
    try {
      const authorToken = await site.tokenFor(author);
      const otherToken = await site.tokenFor(other);

      const runARes = await site.post("/api/v1/runs", authorToken, "create-run-a-key-0001", runBody("run_01JATOMICT0000000000000001"));
      const runBRes = await site.post("/api/v1/runs", authorToken, "create-run-b-key-0001", runBody("run_01JATOMICT0000000000000002"));
      const runCRes = await site.post("/api/v1/runs", authorToken, "create-run-c-key-0001", runBody("run_01JATOMICT0000000000000003"));
      expect(runARes.status).toBe(201);
      expect(runBRes.status).toBe(201);
      expect(runCRes.status).toBe(201);
      const runA = String(runARes.body.serverRunId);
      const runB = String(runBRes.body.serverRunId);
      const runC = String(runCRes.body.serverRunId);

      const intentA = await site.post(`/api/v1/runs/${runA}/trace-intents`, authorToken, "shared-intent-key-0001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v4",
      });
      expect(intentA.status).toBe(201);
      expect(await site.termsOf(runA)).toBe("private-trace-v4");

      const reusedOnB = await site.post(`/api/v1/runs/${runB}/trace-intents`, authorToken, "shared-intent-key-0001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
      });
      expect(reusedOnB.status).toBe(409);
      expect(reusedOnB.body.error).toBe("idempotency_conflict");
      expect(await site.termsOf(runB)).toBeNull();

      const validOnB = await site.post(`/api/v1/runs/${runB}/trace-intents`, authorToken, "fresh-run-b-intent-001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v4",
      });
      expect(validOnB.status).toBe(201);
      expect(await site.termsOf(runB)).toBe("private-trace-v4");

      await site.memory.database
        .prepare("INSERT INTO trace_objects (sha256, r2_key, size_bytes, content_type, created_by_github_id, created_at) VALUES (?, ?, 128, 'application/x-ndjson', ?, '2026-12-07T00:00:00.000Z')")
        .bind(digestA, `traces/sha256/${digestA.slice(0, 2)}/${digestA}`, author.githubId)
        .run();
      await site.memory.database
        .prepare("UPDATE trace_runs SET state = 'trace_uploaded', trace_sha256 = ? WHERE id = ?")
        .bind(digestA, runC)
        .run();
      const conflictTraceOnC = await site.post(`/api/v1/runs/${runC}/trace-intents`, authorToken, "conflict-trace-key-001", {
        sha256: digestB,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(conflictTraceOnC.status).toBe(409);
      expect(conflictTraceOnC.body.error).toBe("trace_conflict");
      expect(await site.termsOf(runC)).toBeNull();

      const matchingOnC = await site.post(`/api/v1/runs/${runC}/trace-intents`, authorToken, "matching-trace-key-001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v4",
      });
      expect(matchingOnC.status).toBe(201);
      expect(await site.termsOf(runC)).toBe("private-trace-v4");

      const retryMismatchTerms = await site.post(`/api/v1/runs/${runA}/trace-intents`, authorToken, "shared-intent-key-0001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(retryMismatchTerms.status).toBe(409);
      expect(retryMismatchTerms.body.error).toBe("trace_terms_conflict");

      const newKeyMismatchTerms = await site.post(`/api/v1/runs/${runA}/trace-intents`, authorToken, "run-a-mismatch-key-001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(newKeyMismatchTerms.status).toBe(409);
      expect(newKeyMismatchTerms.body.error).toBe("trace_terms_conflict");
      expect(await site.intentCount(runA, "run-a-mismatch-key-001")).toBe(0);

      const retryExactTerms = await site.post(`/api/v1/runs/${runA}/trace-intents`, authorToken, "shared-intent-key-0001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v4",
      });
      expect(retryExactTerms.status).toBe(200);

      const otherActor = await site.post(`/api/v1/runs/${runA}/trace-intents`, otherToken, "other-actor-key-000001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(otherActor.status).toBe(404);

      await site.memory.database
        .prepare("UPDATE trace_runs SET state = 'finalized', trace_sha256 = ?, finalized_at = '2026-12-07T00:00:00.000Z' WHERE id = ?")
        .bind(digestA, runB)
        .run();
      const finalizedRun = await site.post(`/api/v1/runs/${runB}/trace-intents`, authorToken, "finalized-run-key-0001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(finalizedRun.status).toBe(409);
      expect(finalizedRun.body.error).toBe("run_finalized");

      const banAt = "2026-12-07T00:00:00.000Z";
      const banManifest = JSON.stringify({ id: "trace-ban-ledger", status: "active" });
      const banSha = "d".repeat(64);
      const enforcementColumns =
        "id, project_id, sequence, action, state_after, appeal_after, reason, evidence_reference, repository_github_id, repository_keys, actor_github_id, actor_github_login, system_issuer, actor_role, decision_source, before_revision, before_manifest_sha256, after_revision, after_manifest_sha256, result, created_at";
      await site.memory.database
        .prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES ('trace-ban-ledger', 1, ?, ?, 'Activated automatically', ?)")
        .bind(banManifest, banSha, banAt)
        .run();
      await site.memory.database
        .prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES ('trace-ban-ledger', 'active', 1, ?, ?, ?, ?)")
        .bind(banManifest, banSha, banAt, banAt)
        .run();
      const banIssuer = JSON.stringify({ kind: "vetting-service", keySha256: "c".repeat(64), assessmentId: "trace-assessment-1", policyVersion: "1", rule: "confirmed-malice" });
      await site.memory.database
        .prepare(`INSERT INTO project_enforcements (${enforcementColumns}) VALUES ('enf_atomic_terms_vet', 'trace-ban-ledger', 1, 'ban', 'banned', 'none', 'confirmed malice', 'trace-scan-1', '9001', '["github:9001"]', NULL, NULL, ?, 'vetting-service', 'standing-rule', 1, ?, NULL, NULL, 'no_revision_needed', ?)`)
        .bind(banIssuer, banSha, banAt)
        .run();
      await site.memory.database
        .prepare(`INSERT INTO project_enforcements (${enforcementColumns}) VALUES ('enf_atomic_terms_ban', 'trace-ban-ledger', 2, 'ban', 'banned', 'none', 'moderator decision', 'trace-scan-1', '9001', '["github:9001"]', '7', 'moderator', NULL, 'project-moderator', 'admin-panel', 1, ?, NULL, NULL, 'no_revision_needed', ?)`)
        .bind(banSha, banAt)
        .run();
      await site.memory.database
        .prepare("INSERT INTO project_maintainer_bans (enforcement_id, github_id, github_login) VALUES ('enf_atomic_terms_ban', ?, ?)")
        .bind(author.githubId, author.login)
        .run();
      const bannedRun = await site.post(`/api/v1/runs/${runA}/trace-intents`, authorToken, "banned-actor-key-00001", {
        sha256: digestA,
        sizeBytes: 128,
        contentType: "application/x-ndjson",
        termsVersion: "private-trace-v1",
      });
      expect(bannedRun.status).toBe(403);
      expect(bannedRun.body.error).toBe("participation_banned");
    } finally {
      await site.close();
    }
  });
});
