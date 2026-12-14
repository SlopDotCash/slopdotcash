// spec/contributor/traceServer.md, "A trace doubles accepted work only through its own single opened pull request, finalized by the merge, with a passing structural check"
import { createHash } from "node:crypto";
import { Effect, Layer, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, describe, expect, it } from "vitest";
import { d1 } from "@repo/platform/d1";
import { Caller, Unauthenticated } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { traceCollectionRoutes } from "../src/traces/collection.vibe";

const qualifiedAt = "2026-12-06T12:00:00.000Z";
const digestOf = (seed: string) => createHash("sha256").update(seed).digest("hex");

describe("trace-qualifications feed cursor", () => {
  const memory = openMemoryD1(readMigrations());
  const db = memory.database;
  afterAll(() => memory.close());

  const seed = async (runId: string) => {
    const digest = digestOf(runId);
    await db.batch([
      db.prepare(
        "INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES (?, ?, '7101', 'trace-author', 'relay', 'org/repo', 'rev-1', 'provider', 'model', 'client', '9.9.9', 'finalized', ?, '2026-12-06T11:00:00.000Z', '2026-12-06T11:30:00.000Z', ?, 'private-trace-v4')",
      ).bind(runId, `client-${runId}`, digest, `create-${runId}`),
      db.prepare(
        "INSERT INTO run_progress_events (id, run_id, github_user_id, kind, occurred_at, source, github_object_id, github_url, head_sha, created_at, idempotency_key) VALUES (?, ?, '7101', 'pull_request_opened', '2026-12-06T11:10:00.000Z', 'agent', ?, 'https://github.com/org/repo/pull/1', NULL, '2026-12-06T11:10:00.000Z', ?)",
      ).bind(`event-${runId}`, runId, `PR_${runId}`, `event-key-${runId}`),
      db.prepare(
        "INSERT INTO trace_qualifications (run_id, github_user_id, trace_sha256, validator_version, outcome, reason, at, end_commit, session_started_at, session_ended_at) VALUES (?, '7101', ?, 'slop-trace-structure-3', 'qualified', 'session_export', ?, ?, '2026-12-06T11:00:00.000Z', '2026-12-06T11:29:00.000Z')",
      ).bind(runId, digest, qualifiedAt, "f".repeat(40)),
    ]);
  };

  it("a reader that keeps its cursor misses no later check recorded in the same millisecond", async () => {
    for (let index = 0; index <= 500; index += 1) {
      await seed(`run-${String(index).padStart(4, "0")}`);
    }
    const services = Layer.mergeAll(
      d1(db),
      Layer.succeed(Caller, { current: () => Effect.fail(new Unauthenticated()) }),
    );
    const runtime = ManagedRuntime.make(services);
    const web = HttpRouter.toWebHandler(
      Layer.provideMerge(traceCollectionRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
      { memoMap: runtime.memoMap, disableLogger: true },
    );
    try {
      const first = await web.handler(new Request("https://example.test/api/v1/trace-qualifications"));
      expect(first.status).toBe(200);
      const page = (await first.json()) as { qualifications: Array<{ runId: string }>; nextCursor: string | null };
      expect(page.qualifications).toHaveLength(500);
      expect(page.nextCursor).not.toBeNull();

      await seed("run-0000-late");

      const second = await web.handler(
        new Request(`https://example.test/api/v1/trace-qualifications?cursor=${encodeURIComponent(page.nextCursor ?? "")}`),
      );
      expect(second.status).toBe(200);
      const rest = (await second.json()) as { qualifications: Array<{ runId: string }> };
      expect(rest.qualifications.map((row) => row.runId).sort()).toEqual(["run-0000-late", "run-0500"]);

      const legacy = await web.handler(
        new Request(`https://example.test/api/v1/trace-qualifications?cursor=${encodeURIComponent(`${qualifiedAt}|run-0499`)}`),
      );
      expect(legacy.status).toBe(200);
      const legacyRest = (await legacy.json()) as { qualifications: Array<{ runId: string }> };
      expect(legacyRest.qualifications.map((row) => row.runId).sort()).toEqual(["run-0000-late", "run-0500"]);
    } finally {
      await web.dispose();
      await runtime.dispose();
    }
  });
});
