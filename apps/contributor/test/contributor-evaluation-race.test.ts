// spec/contributor/evaluationRun.md, "A run records its evaluation mark once, with the revision that accepted it"
import { assert, describe, it } from "@effect/vitest";
import { vi } from "vitest";
import { Effect, Layer, ManagedRuntime } from "effect";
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
import { RegistryManifests } from "@repo/ports/backend";
import { EnforcementRows } from "@repo/ports/security";
import { IntakeHealthLive } from "@repo/operations/live";
import { traceApiOrigins } from "../src/client/traces.vibe";
import { runRoutes } from "../src/runs/routes.vibe";
import { contributorLifetimeSeconds } from "../src/session/bearer.ts";
import { signToken, traceServices } from "../src/session/tokens.vibe";
import { TraceObjects } from "../src/traces/objects.vibe";

const initialNowMs = Date.parse("2026-12-01T00:00:00.000Z");
const apiOrigin = traceApiOrigins.production;
const policyRevision = "a".repeat(40);
const dummyFetcher: Fetcher = { fetch: () => Promise.resolve(new Response("unused", { status: 404 })) };

function projectManifest(projectId: string, evaluationRuns: boolean): string {
  return JSON.stringify({
    id: projectId,
    slug: projectId,
    name: projectId,
    status: "active",
    listingTier: "verified",
    slopbot: { evaluationRuns },
  });
}

describe("evaluation run write-time consent race", () => {
  it("refuses with evaluation_not_accepted and writes neither run nor mark when project opts out between read and write", async () => {
    const memory = openMemoryD1(readMigrations());
    const db = memory.database;
    const clock = settableClock(initialNowMs);
    const dbLayer = d1(db);
    const rolesLayer = Layer.orDie(rolesFrom({ ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "" }));
    const authLayer = Layer.provideMerge(
      traceServices({ TRACE_AUTH_SECRET: "evaluation-race-test-secret-0123456789012345", SLOP_IDENTITY: dummyFetcher }),
      Layer.mergeAll(rolesLayer, webCrypto),
    );
    const liveManifestsRuntime = ManagedRuntime.make(Layer.provide(RegistryManifestsLive, dbLayer));

    let optOutTriggered = false;
    const racingManifestsLayer = Layer.succeed(RegistryManifests, {
      current: () => Effect.promise(() => liveManifestsRuntime.runPromise(Effect.flatMap(RegistryManifests, (m) => m.current()))),
      project: (projectId: string) => Effect.promise(async () => {
        const loaded = await liveManifestsRuntime.runPromise(Effect.flatMap(RegistryManifests, (m) => m.project(projectId)));
        if (!optOutTriggered && loaded !== undefined && projectId === "p-race") {
          optOutTriggered = true;
          const optedOutManifest = projectManifest("p-race", false);
          const optedOutDigest = await liveManifestsRuntime.runPromise(sha256Hex(optedOutManifest).pipe(Effect.provide(webCrypto)));
          const at = new Date(initialNowMs + 500).toISOString();
          await db.batch([
            db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES (?, 2, ?, ?, 'Updated', ?)")
              .bind("p-race", optedOutManifest, optedOutDigest, at),
            db.prepare("UPDATE projects SET revision = 2, manifest = ?, manifest_sha256 = ?, updated_at = ? WHERE id = ?")
              .bind(optedOutManifest, optedOutDigest, at, "p-race"),
          ]);
        }
        return loaded;
      }),
    });

    const services = Layer.mergeAll(
      dbLayer,
      clock.layer,
      webCrypto,
      Layer.orDie(deploymentTier("production")),
      rolesLayer,
      Layer.succeed(Caller, { current: () => Effect.fail(new Unauthenticated()) }),
      authLayer,
      Layer.provide(RestrictionsLive, Layer.merge(dbLayer, Layer.succeed(EnforcementRows, {
        scope: () => Effect.die(new Error("unused")),
        decode: () => Effect.die(new Error("unused")),
        writes: () => Effect.die(new Error("unused")),
        generation: () => Effect.die(new Error("unused")),
        restrictions: () => Effect.die(new Error("unused")),
        recordedAt: () => Effect.succeed(undefined),
        reinstatement: () => Effect.die(new Error("unused")),
      }))),
      racingManifestsLayer,
      Layer.succeed(TraceObjects, {
        store: () => Effect.die(new Error("unused")),
        read: () => Effect.die(new Error("unused")),
      }),
      Layer.provide(IntakeHealthLive, dbLayer),
    );

    const runtime = ManagedRuntime.make(services);
    const web = HttpRouter.toWebHandler(
      Layer.provideMerge(runRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
      { memoMap: runtime.memoMap, disableLogger: true },
    );

    try {
      const at = new Date(initialNowMs).toISOString();
      const initialManifest = projectManifest("p-race", true);
      const initialDigest = await runtime.runPromise(sha256Hex(initialManifest));
      await db.batch([
        db.prepare("INSERT INTO project_revisions (project_id, revision, manifest, manifest_sha256, reason, created_at) VALUES ('p-race', 1, ?, ?, 'Registered', ?)")
          .bind(initialManifest, initialDigest, at),
        db.prepare("INSERT INTO projects (id, status, revision, manifest, manifest_sha256, created_at, updated_at) VALUES ('p-race', 'active', 1, ?, ?, ?, ?)")
          .bind(initialManifest, initialDigest, at, at),
      ]);

      const issuedAt = Math.floor(initialNowMs / 1000);
      const token = await runtime.runPromise(signToken({
        githubId: "8000101",
        githubLogin: "eval-author",
        roles: ["contributor"],
        issuedAt,
        expiresAt: issuedAt + contributorLifetimeSeconds,
        tokenId: "eval_race_token_0001",
      }));

      const response = await web.handler(new Request(`${apiOrigin}/api/v1/runs`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          "idempotency-key": "eval-race-idempotency-key-0001",
        },
        body: JSON.stringify({
          clientRunId: "eval_race_client_run_0001",
          projectId: "p-race",
          repository: "org/shared-repo",
          projectPolicyRevision: policyRevision,
          provider: "anthropic",
          model: "claude-opus-4-5",
          client: "claude-code",
          clientVersion: "1.0.0",
          evaluation: true,
        }),
      }));

      assert.strictEqual(optOutTriggered, true);
      assert.strictEqual(response.status, 409);
      const payload = (await response.json()) as { readonly error?: string };
      assert.strictEqual(payload.error, "evaluation_not_accepted");

      const runsCount = await db.prepare("SELECT COUNT(*) AS n FROM trace_runs").all();
      const marksCount = await db.prepare("SELECT COUNT(*) AS n FROM evaluation_runs").all();
      assert.strictEqual(Number(runsCount.results[0]?.n), 0);
      assert.strictEqual(Number(marksCount.results[0]?.n), 0);
    } finally {
      await web.dispose();
      await runtime.dispose();
      await liveManifestsRuntime.dispose();
      memory.close();
    }
  });

  it("forwards extra probe fields through driver.receive to the POST /api/v1/runs HTTP boundary", async () => {
    const { driver } = await import("./drivers/contributor__evaluationRun.ts");
    const OriginalRequest = globalThis.Request;
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "Request",
      class extends OriginalRequest {
        constructor(
          input: ConstructorParameters<typeof Request>[0],
          init?: ConstructorParameters<typeof Request>[1],
        ) {
          super(input, init);
          if (typeof init?.body === "string") {
            bodies.push(JSON.parse(init.body) as Record<string, unknown>);
          }
        }
      },
    );
    try {
      await driver.reset();
      const outcome = await driver.receive?.("evaluationRun", {
        type: "createRun",
        serverRun: "run-a",
        project: 1,
        evaluation: false,
        saved: "Absent",
        revision: 1,
        unexpected: "ignored",
      });
      assert.strictEqual(outcome, "accepted");
      assert.strictEqual(bodies.length, 1);
      assert.strictEqual(bodies[0]?.unexpected, "ignored");
    } finally {
      vi.unstubAllGlobals();
      await driver[Symbol.asyncDispose]();
    }
  });
});
