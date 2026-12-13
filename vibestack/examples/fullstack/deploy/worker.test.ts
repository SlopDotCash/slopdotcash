import path from "node:path";
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import { resolveStage, workerOnlyProviders } from "vibestack/alchemy";
import Stack from "../alchemy.run.ts";
import { eventsRoute, snapshotRoute, streamRoute } from "../gen/server.ts";
import { CorruptStateError, isJsonContentType, parseLegacyTodoStrict, parseTodoSqlStrict } from "./lib.ts";

const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const providers = await workerOnlyProviders<Providers>({ from: import.meta.url });

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({
  providers,
  dev: true,
  sidecar: false,
  stage,
});

const stack = beforeAll(deploy(Stack));
afterAll(destroy(Stack));

test(
  "serves built React SPA assets, health check, security headers, and JSON 404 on unknown /api/* in local workerd",
  Effect.gen(function* () {
    const { url } = yield* stack;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    const spa = yield* HttpClient.get(url);
    expect(spa.status).toBe(200);
    expect(spa.headers["x-content-type-options"]).toBe("nosniff");
    expect(spa.headers["x-frame-options"]).toBe("DENY");
    expect(yield* spa.text).toContain("<div id=\"root\">");
    const health = yield* HttpClient.get(`${url}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(yield* health.json).toMatchObject({ ok: true, example: "fullstack" });
    const unknownApi = yield* HttpClient.get(`${url}/api/does-not-exist`);
    expect(unknownApi.status).toBe(404);
    expect(yield* unknownApi.json).toEqual({ error: "not found" });
  }),
);

test(
  "persists todos in SQLite DO, enforces protocol validation, and pushes SSE updates",
  Effect.gen(function* () {
    const { url } = yield* stack;
    const base = url.replace(/\/$/, "");
    const room = `test-${Date.now()}`;
    const eventsUrl = `${base}${eventsRoute.path}?room=${encodeURIComponent(room)}`;
    const snapshotUrl = `${base}${snapshotRoute.path}?room=${encodeURIComponent(room)}`;
    const streamUrl = `${base}${streamRoute.path}?room=${encodeURIComponent(room)}`;

    const wrongContentType = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.text("plain"),
    });
    expect(wrongContentType.status).toBe(415);
    yield* wrongContentType.text;

    const malformed = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.jsonUnsafe({ bogus: true }),
    });
    expect(malformed.status).toBe(400);
    yield* malformed.text;

    const abort = new AbortController();
    const sseResponse = yield* Effect.promise(() => fetch(streamUrl, { signal: abort.signal }));
    expect(sseResponse.status).toBe(200);
    expect(sseResponse.headers.get("content-type")).toContain("text/event-stream");
    const reader = sseResponse.body?.getReader();
    expect(reader).toBeDefined();

    const decoder = new TextDecoder();
    const readFrame = () =>
      Effect.promise(async () => {
        const chunk = await reader!.read();
        return decoder.decode(chunk.value);
      });

    const initialFrame = yield* readFrame();
    expect(initialFrame).toContain("\"version\":0");

    const createRes = yield* Effect.promise(() =>
      fetch(eventsUrl, {
        method: "POST",
        headers: { "content-type": "Application/JSON; charset=utf-8" },
        body: JSON.stringify({
          type: "request",
          client: "alice",
          seq: 1,
          op: { tag: "Create", id: "item-1", title: "Ship Alchemy" },
        }),
      }),
    );
    expect(createRes.status).toBe(200);
    expect(yield* Effect.promise(() => createRes.json())).toEqual({
      ok: true,
      seq: 1,
      version: 1,
      todos: [{ id: "item-1", title: "Ship Alchemy", done: false, deleted: false }],
    });

    const pushedFrame = yield* readFrame();
    expect(pushedFrame).toContain("\"version\":1");
    expect(pushedFrame).toContain("Ship Alchemy");

    const burst1 = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.jsonUnsafe({
        type: "request",
        client: "alice",
        seq: 2,
        op: { tag: "Create", id: "item-2", title: "Burst one" },
      }),
    });
    expect(burst1.status).toBe(200);
    yield* burst1.text;

    const burst2 = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.jsonUnsafe({
        type: "request",
        client: "alice",
        seq: 3,
        op: { tag: "Create", id: "item-3", title: "Burst two" },
      }),
    });
    expect(burst2.status).toBe(200);
    yield* burst2.text;

    let burstFrames = "";
    while (!burstFrames.includes("\"version\":3")) {
      const next = yield* readFrame();
      if (!next) break;
      burstFrames += next;
    }
    expect(burstFrames).toContain("Burst one");
    expect(burstFrames).toContain("Burst two");

    abort.abort();
    yield* Effect.promise(() => reader!.cancel().catch(() => undefined));

    const duplicate = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.jsonUnsafe({
        type: "request",
        client: "alice",
        seq: 1,
        op: { tag: "Create", id: "item-1", title: "Ship Alchemy" },
      }),
    });
    expect(duplicate.status).toBe(200);
    expect(yield* duplicate.json).toMatchObject({ ok: true, seq: 1, version: 3 });

    const toggle = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.jsonUnsafe({
        type: "request",
        client: "alice",
        seq: 4,
        op: { tag: "SetDone", id: "item-1", done: true },
      }),
    });
    expect(toggle.status).toBe(200);
    expect(yield* toggle.json).toMatchObject({
      ok: true,
      seq: 4,
      version: 4,
      todos: [
        { id: "item-1", title: "Ship Alchemy", done: true, deleted: false },
        { id: "item-2", title: "Burst one", done: false, deleted: false },
        { id: "item-3", title: "Burst two", done: false, deleted: false },
      ],
    });

    const snap = yield* HttpClient.get(snapshotUrl);
    expect(snap.status).toBe(200);
    expect(yield* snap.json).toEqual({
      version: 4,
      todos: [
        { id: "item-1", title: "Ship Alchemy", done: true, deleted: false },
        { id: "item-2", title: "Burst one", done: false, deleted: false },
        { id: "item-3", title: "Burst two", done: false, deleted: false },
      ],
    });

    const jsonlRejected = yield* Effect.promise(() =>
      fetch(eventsUrl, {
        method: "POST",
        headers: { "content-type": "application/jsonl" },
        body: JSON.stringify({
          type: "request",
          client: "alice",
          seq: 5,
          op: { tag: "Remove", id: "item-1" },
        }),
      }),
    );
    expect(jsonlRejected.status).toBe(415);

    const deleteNormal = yield* HttpClient.del(`${base}/api/smoke?room=${encodeURIComponent(room)}`);
    expect(deleteNormal.status).toBe(403);
    yield* deleteNormal.text;

    const smokeRoom = `smoke-${Date.now()}`;
    const smokeCreate = yield* HttpClient.post(`${base}${eventsRoute.path}?room=${encodeURIComponent(smokeRoom)}`, {
      body: HttpBody.jsonUnsafe({
        type: "request",
        client: "smoke",
        seq: 1,
        op: { tag: "Create", id: "s1", title: "Smoke" },
      }),
    });
    expect(smokeCreate.status).toBe(200);
    yield* smokeCreate.text;
    const smokePurge = yield* HttpClient.del(`${base}/api/smoke?room=${encodeURIComponent(smokeRoom)}`);
    expect(smokePurge.status).toBe(200);
    yield* smokePurge.text;
    const afterPurge = yield* HttpClient.get(`${base}${snapshotRoute.path}?room=${encodeURIComponent(smokeRoom)}`);
    expect(afterPurge.status).toBe(200);
    expect(yield* afterPurge.json).toEqual({ version: 0, todos: [] });
  }),
);

test(
  'fails closed on corrupt SQLite/KV todo state and enforces exact JSON media types (spec/server.md, "The server holds the list, its version and a log of every request it answered")',
  Effect.gen(function* () {
    expect(() => parseTodoSqlStrict({ version: 1, todos: "{bad" }, [])).toThrow(CorruptStateError);
    expect(() => parseTodoSqlStrict({ version: 99, todos: "[]" }, [])).toThrow(CorruptStateError);
    expect(() =>
      parseTodoSqlStrict(undefined, [{ client: "a", seq: 1, op: "{}", ok: 1 }]),
    ).toThrow(CorruptStateError);
    expect(() => parseLegacyTodoStrict({ version: -1, todos: [], log: [] })).toThrow(CorruptStateError);
    expect(() =>
      parseTodoSqlStrict({ version: 1, todos: "[]" }, [{ client: "a", seq: 1, op: "{}", ok: 2 }]),
    ).toThrow(CorruptStateError);
    expect(isJsonContentType("Application/JSON; charset=utf-8")).toBe(true);
    expect(isJsonContentType("application/jsonl")).toBe(false);
  }),
);
