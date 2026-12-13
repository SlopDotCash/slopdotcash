// spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"
import { Cause, Duration, Effect, Exit, Fiber, Layer, Redacted } from "effect";
import { FetchHttpClient } from "effect/http";
import { TestClock } from "effect/testing";
import { describe, expect, it } from "vitest";
import { ConstraintViolation, D1, DatabaseFailure, sql } from "../src/d1.vibe";
import { type D1HttpOptions, d1Http } from "../src/d1Http.vibe";

const citation = 'spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"';
const token = Redacted.make("cloudflare-secret-token-for-d1-http-test-0123456789");

const validOkBody = JSON.stringify({
  success: true,
  errors: [],
  messages: [],
  result: [{ success: true, results: [{ id: 1, name: "one" }], meta: { changes: 0 } }],
});

function trackedStream(chunks: ReadonlyArray<Uint8Array>) {
  let index = 0;
  let pulls = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulls += 1;
        const next = chunks[index];
        index += 1;
        if (next === undefined) {
          controller.close();
          return;
        }
        controller.enqueue(next);
      },
      cancel() {
        cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, stats: () => ({ pulls, cancelled }) };
}

function stalledStream() {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start() {
      return undefined;
    },
    cancel() {
      cancelled = true;
    },
  });
  return { stream, stats: () => ({ cancelled }) };
}

async function runQuery(
  options: D1HttpOptions,
  respond: (input: string | URL | Request, init?: RequestInit) => Response,
) {
  let calls = 0;
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const mockFetch = ((input: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    capturedUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    capturedInit = init;
    return Promise.resolve(respond(input, init));
  }) as typeof globalThis.fetch;

  const clientLayer = FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, mockFetch)));
  const dbLayer = d1Http(options).pipe(Layer.provide(clientLayer));
  const program = Effect.gen(function* () {
    const db = yield* D1;
    return yield* db.all(sql`SELECT id, name FROM items`);
  });
  const exit = await Effect.runPromise(Effect.exit(Effect.provide(program, dbLayer)));
  if (Exit.isSuccess(exit)) {
    return { ok: true as const, rows: exit.value, calls, url: capturedUrl, init: capturedInit };
  }
  const failure = Cause.squash(exit.cause);
  return {
    ok: false as const,
    tag:
      failure instanceof DatabaseFailure
        ? failure._tag
        : failure instanceof ConstraintViolation
          ? failure._tag
          : String(failure),
    message:
      failure instanceof DatabaseFailure || failure instanceof ConstraintViolation
        ? failure.message
        : String(failure),
    calls,
    url: capturedUrl,
    init: capturedInit,
  };
}

describe("d1Http transport bounds, timeout, redirect, and URL safety", () => {
  it(`rejects path-traversal or malformed accountId, databaseId, and api origins without firing outbound Bearer requests (${citation})`, async () => {
    const invalidOptions: ReadonlyArray<D1HttpOptions> = [
      { accountId: "", databaseId: "database-1", token },
      { accountId: "../user/tokens#", databaseId: "database-1", token },
      { accountId: "acc/1", databaseId: "database-1", token },
      { accountId: "acc?x=1", databaseId: "database-1", token },
      { accountId: "..", databaseId: "database-1", token },
      { accountId: "account-1", databaseId: "", token },
      { accountId: "account-1", databaseId: "../other", token },
      { accountId: "account-1", databaseId: "db/1", token },
      { accountId: "account-1", databaseId: "db?x=1", token },
      { accountId: "account-1", databaseId: "db#frag", token },
      { accountId: "account-1", databaseId: "database-1", token, api: "http://api.cloudflare.com/client/v4" },
      { accountId: "account-1", databaseId: "database-1", token, api: "https://user:pass@api.cloudflare.com/client/v4" },
      { accountId: "account-1", databaseId: "database-1", token, api: "https://api.cloudflare.com/client/v4?x=1" },
      { accountId: "account-1", databaseId: "database-1", token, api: "https://api.cloudflare.com/client/v4#frag" },
      { accountId: "account-1", databaseId: "database-1", token, api: "not-a-url" },
    ];

    for (const options of invalidOptions) {
      const result = await runQuery(options, () => new Response(validOkBody, { status: 200 }));
      expect(result.ok, `expected failure for ${JSON.stringify({ ...options, token: "redacted" })}`).toBe(false);
      expect(result.tag).toBe("DatabaseFailure");
      expect(result.calls).toBe(0);
    }

    const loopback = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token, api: "http://127.0.0.1:8787/client/v4/" },
      () => new Response(validOkBody, { status: 200 }),
    );
    expect(loopback.ok).toBe(true);
    expect(loopback.calls).toBe(1);
    expect(loopback.url).toBe("http://127.0.0.1:8787/client/v4/accounts/account-1/d1/database/database-1/query");
  });

  it(`disables redirects and caching and refuses 3xx responses without reading the body (${citation})`, async () => {
    const body = trackedStream([new TextEncoder().encode("redirected")]);
    const result = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token },
      () =>
        new Response(body.stream, {
          status: 302,
          headers: { location: "https://evil.example/steal" },
        }),
    );
    expect(result.ok).toBe(false);
    expect(result.tag).toBe("DatabaseFailure");
    expect(result.calls).toBe(1);
    expect(result.init?.redirect).toBe("manual");
    expect(result.init?.cache).toBe("no-store");
    expect(body.stats().pulls).toBe(0);
  });

  it(`fails closed before reading the stream when Content-Length is malformed or exceeds the response cap (${citation})`, async () => {
    for (const badLength of ["not-a-number", "-1", "100, 100", String(64 * 1024 * 1024 + 1)]) {
      const body = trackedStream([new TextEncoder().encode(validOkBody)]);
      const result = await runQuery(
        { accountId: "account-1", databaseId: "database-1", token },
        () =>
          new Response(body.stream, {
            status: 200,
            headers: { "content-type": "application/json", "content-length": badLength },
          }),
      );
      expect(result.ok, `expected fail-closed for Content-Length=${badLength}`).toBe(false);
      expect(result.tag).toBe("DatabaseFailure");
      expect(body.stats().pulls).toBe(0);
    }
  });

  it(`aborts an unbounded streamed response exceeding 64 MiB instead of buffering it into memory (${citation})`, async () => {
    const prefix = new TextEncoder().encode('{"success":true,"result":[{"success":true,"results":[{"pad":"');
    const filler = new Uint8Array(1024 * 1024);
    filler.fill(0x41);
    const suffix = new TextEncoder().encode('"}],"meta":{"changes":0}}]}');
    const chunks: Uint8Array[] = [prefix, ...Array.from({ length: 65 }, () => filler), suffix];
    const body = trackedStream(chunks);

    const result = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token },
      () =>
        new Response(body.stream, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(result.ok).toBe(false);
    expect(result.tag).toBe("DatabaseFailure");
    expect(body.stats().pulls).toBeLessThan(chunks.length);
  });

  it(`rejects invalid UTF-8 bytes in a 200 response instead of silently decoding replacement characters (${citation})`, async () => {
    const head = new TextEncoder().encode('{"success":true,"result":[{"success":true,"results":[{"name":"');
    const tail = new TextEncoder().encode('"}],"meta":{"changes":0}}]}');
    const corrupted = new Uint8Array(head.length + 2 + tail.length);
    corrupted.set(head, 0);
    corrupted.set([0xff, 0xfe], head.length);
    corrupted.set(tail, head.length + 2);

    const result = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token },
      () => new Response(corrupted, { status: 200, headers: { "content-type": "application/json" } }),
    );
    expect(result.ok).toBe(false);
    expect(result.tag).toBe("DatabaseFailure");
  });

  it(`times out a stalled response body stream inside the 30s exchange deadline (${citation})`, async () => {
    const stalled = stalledStream();
    const mockFetch = (() =>
      Promise.resolve(
        new Response(stalled.stream, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as typeof globalThis.fetch;

    const clientLayer = FetchHttpClient.layer.pipe(Layer.provide(Layer.succeed(FetchHttpClient.Fetch, mockFetch)));
    const dbLayer = d1Http({ accountId: "account-1", databaseId: "database-1", token }).pipe(Layer.provide(clientLayer));

    const outcome = await Effect.runPromise(
      Effect.provide(
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(
            Effect.gen(function* () {
              const db = yield* D1;
              return yield* db.all(sql`SELECT 1`);
            }).pipe(Effect.provide(dbLayer)),
          );
          yield* Effect.yieldNow;
          yield* TestClock.adjust(Duration.seconds(31));
          yield* Effect.yieldNow;
          const exit = fiber.pollUnsafe();
          if (exit === undefined) {
            yield* Fiber.interrupt(fiber);
            return { settled: false as const };
          }
          if (Exit.isSuccess(exit)) return { settled: true as const, ok: true as const };
          const failure = Cause.squash(exit.cause);
          return {
            settled: true as const,
            ok: false as const,
            tag: failure instanceof DatabaseFailure ? failure._tag : String(failure),
          };
        }),
        TestClock.layer(),
      ),
    );
    expect(outcome).toEqual({ settled: true, ok: false, tag: "DatabaseFailure" });
  });

  it(`still returns valid query rows and classifies SQLITE_CONSTRAINT errors as ConstraintViolation (${citation})`, async () => {
    const ok = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token },
      () => new Response(validOkBody, { status: 200, headers: { "content-type": "application/json" } }),
    );
    expect(ok).toMatchObject({ ok: true, rows: [{ id: 1, name: "one" }], calls: 1 });

    const constraint = await runQuery(
      { accountId: "account-1", databaseId: "database-1", token },
      () =>
        new Response(
          JSON.stringify({
            success: false,
            errors: [{ message: "UNIQUE constraint failed: items.id: SQLITE_CONSTRAINT" }],
            result: [],
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
    );
    expect(constraint).toMatchObject({
      ok: false,
      tag: "ConstraintViolation",
      message: "UNIQUE constraint failed: items.id: SQLITE_CONSTRAINT",
    });
  });
});
