// spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { sha256Hex, webCrypto } from "@repo/platform/crypto";
import { D1, type Statement } from "@repo/platform/d1";
import { Caller } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { Restrictions } from "@repo/ports/backend";
import { agentKeyRoutes } from "../src/agentKey/routes.vibe";

const initialNowMs = Date.parse("2026-12-01T00:00:00.000Z");
const competitorHash = "b".repeat(64);

describe("agent key creation race", () => {
  it("answers with the key this request created when a concurrent rotation lands before the answer is read", async () => {
    const memory = openMemoryD1(readMigrations());
    const db = memory.database;
    const clock = settableClock(initialNowMs);
    let rotated = false;
    const prepare = (statement: Statement) => db.prepare(statement.text).bind(...statement.params);
    const racingD1 = Layer.succeed(D1, {
      all: (statement: Statement) => Effect.promise(async () => (await prepare(statement).all()).results),
      run: (statement: Statement) => Effect.promise(async () => (await prepare(statement).run()).meta.changes),
      batch: (statements: ReadonlyArray<Statement>) => Effect.promise(async () => {
        const results = await db.batch(statements.map(prepare));
        if (!rotated && statements.some((statement) => statement.text.includes("INSERT INTO agent_keys"))) {
          rotated = true;
          const at = new Date(initialNowMs + 60_000).toISOString();
          await db.batch([
            db.prepare("UPDATE agent_keys SET revoked_at = ? WHERE github_id = ? AND revoked_at IS NULL").bind(at, "7101"),
            db.prepare("INSERT INTO agent_keys (key_sha256, github_id, created_at) VALUES (?, ?, ?)").bind(competitorHash, "7101", at),
          ]);
        }
        return results.map((result) => ({ rows: result.results, changes: result.meta.changes }));
      }),
    });
    const services = Layer.mergeAll(
      racingD1,
      clock.layer,
      webCrypto,
      Layer.succeed(Caller, { current: () => Effect.succeed({ githubId: "7101", login: "trace-author", actorId: "actor-7101" }) }),
      Layer.succeed(Restrictions, {
        account: () => Effect.succeed({ banned: false }),
        project: () => Effect.succeed({ restricted: false }),
        fence: () => Effect.die(new Error("unused")),
        unbanned: () => Effect.die(new Error("unused")),
      }),
    );
    const runtime = ManagedRuntime.make(services);
    const web = HttpRouter.toWebHandler(
      Layer.provideMerge(agentKeyRoutes as Layer.Layer<never, never, HttpRouter.HttpRouter>, services),
      { memoMap: runtime.memoMap, disableLogger: true },
    );
    try {
      const at = new Date(initialNowMs).toISOString();
      await db.prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public) VALUES (?, ?, ?, ?, 1)")
        .bind("actor-7101", "7101", "trace-author", at).run();
      const response = await web.handler(new Request("https://slop.test/api/v1/agent-key", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://slop.test" },
        body: JSON.stringify({}),
      }));
      const payload = (await response.json()) as {
        readonly key?: { readonly createdAt?: string; readonly lastUsedAt?: string | null } | null;
        readonly secret?: string;
      };
      assert.strictEqual(rotated, true);
      assert.strictEqual(response.status, 201);
      assert.strictEqual(typeof payload.secret, "string");
      const secretHash = await runtime.runPromise(sha256Hex(payload.secret ?? ""));
      const own = await db.prepare("SELECT created_at FROM agent_keys WHERE key_sha256 = ?").bind(secretHash).all();
      const inUse = await db.prepare("SELECT key_sha256 FROM agent_keys WHERE github_id = ? AND revoked_at IS NULL").bind("7101").all();
      assert.strictEqual(inUse.results[0]?.key_sha256, competitorHash);
      assert.strictEqual(payload.key?.createdAt, own.results[0]?.created_at);
      assert.strictEqual(payload.key?.createdAt, at);
      assert.strictEqual(payload.key?.lastUsedAt, null);
    } finally {
      await web.dispose();
      await runtime.dispose();
      memory.close();
    }
  });
});
