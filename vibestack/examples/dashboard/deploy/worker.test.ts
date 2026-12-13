import path from "node:path";
import type { Providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as Redacted from "effect/Redacted";
import { resolveStage, workerOnlyProviders } from "vibestack/alchemy";
import Stack from "../alchemy.run.ts";
import {
  CorruptStateError,
  authenticateDashboardSender,
  parseLegacyDashboardStrict,
  parseProjectsSqlStrict,
  parseTrackerSqlStrict,
} from "./lib.ts";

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
  "serves inspector page, health check, validates room input, and requires auth on /api/state in local workerd",
  Effect.gen(function* () {
    const { url, senderTokens } = yield* stack;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    const page = yield* HttpClient.get(url);
    expect(page.status).toBe(200);
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["x-frame-options"]).toBe("DENY");
    expect(yield* page.text).toContain("Vibestack Dashboard Example");
    const health = yield* HttpClient.get(`${url}/api/health`);
    expect(health.status).toBe(200);
    expect(yield* health.json).toEqual({ ok: true, example: "dashboard" });
    const badRoom = yield* HttpClient.get(`${url}/api/state?room=${encodeURIComponent("../bad room")}`, {
      headers: { authorization: `Bearer ${Redacted.value(senderTokens.ana)}` },
    });
    expect(badRoom.status).toBe(400);
    yield* badRoom.text;
    const unauthState = yield* HttpClient.get(`${url}/api/state`);
    expect(unauthState.status).toBe(401);
    yield* unauthState.text;
  }),
);

test(
  'persists signed-in tracker and project transitions with strict per-role authorization and at-most-once notify dedupe (spec/tracker.md, "Only a project member can edit through the dashboard")',
  Effect.gen(function* () {
    const { url, senderTokens } = yield* stack;
    const base = url.replace(/\/$/, "");
    const room = `test-${Date.now()}`;
    const eventsUrl = `${base}/api/events?room=${encodeURIComponent(room)}`;
    const authHeader = (by: keyof typeof senderTokens) => ({
      authorization: `Bearer ${Redacted.value(senderTokens[by])}`,
    });
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      HttpClient.post(eventsUrl, { body: HttpBody.jsonUnsafe(body), headers });
    const send = (by: keyof typeof senderTokens, body: unknown) =>
      post(body, authHeader(by));

    const wrongContentType = yield* HttpClient.post(eventsUrl, {
      body: HttpBody.text("plain"),
      headers: authHeader("ana"),
    });
    expect(wrongContentType.status).toBe(415);
    yield* wrongContentType.text;

    const clockProjectConnect = yield* send("clock", {
      target: "projects",
      event: { type: "connect", key: "hijack", sheet: "s-hijack", channel: "#hijack" },
    });
    expect(clockProjectConnect.status).toBe(403);
    yield* clockProjectConnect.text;

    const notifierProjectConnect = yield* send("notifier", {
      target: "projects",
      event: { type: "connect", key: "hijack", sheet: "s-hijack", channel: "#hijack" },
    });
    expect(notifierProjectConnect.status).toBe(403);
    yield* notifierProjectConnect.text;

    const sheetProjectConnect = yield* send("sheet", {
      target: "projects",
      event: { type: "connect", key: "hijack", sheet: "s-hijack", channel: "#hijack" },
    });
    expect(sheetProjectConnect.status).toBe(403);
    yield* sheetProjectConnect.text;

    const connect1 = yield* send("ana", {
      target: "projects",
      event: { type: "connect", key: "alpha", sheet: "sheet-1", channel: "#alpha" },
    });
    expect(connect1.status).toBe(200);
    yield* connect1.text;

    const clockDisconnect = yield* send("clock", {
      target: "projects",
      event: { type: "disconnect", key: "alpha" },
    });
    expect(clockDisconnect.status).toBe(403);
    yield* clockDisconnect.text;

    const conflict = yield* send("ana", {
      target: "projects",
      event: { type: "connect", key: "beta", sheet: "sheet-2", channel: "#alpha" },
    });
    expect(conflict.status).toBe(409);
    yield* conflict.text;

    const unsigned = yield* post({ event: { type: "create" } });
    expect(unsigned.status).toBe(401);
    yield* unsigned.text;
    const forged = yield* post({ event: { type: "create" } }, { authorization: "Bearer forged" });
    expect(forged.status).toBe(401);
    yield* forged.text;

    const impersonated = yield* send("clock", { event: { type: "create" }, by: "ana" });
    expect(impersonated.status).toBe(400);
    expect(yield* impersonated.json).toEqual({ ok: false, error: "the sender comes from sign-in, not from the body" });

    const clockCreate = yield* send("clock", { event: { type: "create" } });
    expect(clockCreate.status).toBe(409);
    yield* clockCreate.text;

    const create = yield* post(
      { event: { type: "create" } },
      { authorization: `bearer ${Redacted.value(senderTokens.ana)}` },
    );
    expect(create.status).toBe(200);
    yield* create.text;

    const clockHandDelete = yield* send("clock", { event: { type: "handDeleteTask", id: 1 } });
    expect(clockHandDelete.status).toBe(403);
    yield* clockHandDelete.text;

    const notifierHandDeleteOwner = yield* send("notifier", { event: { type: "handDeleteOwner", owner: "ana" } });
    expect(notifierHandDeleteOwner.status).toBe(403);
    yield* notifierHandDeleteOwner.text;

    const anaTick = yield* send("ana", { event: { type: "tick" } });
    expect(anaTick.status).toBe(403);
    yield* anaTick.text;

    const anaNotify = yield* send("ana", { event: { type: "notify" } });
    expect(anaNotify.status).toBe(403);
    yield* anaNotify.text;

    const assign = yield* send("ana", { event: { type: "addOwner", id: 1, owner: "ben" } });
    expect(assign.status).toBe(200);
    yield* assign.text;

    const status = yield* send("ana", { event: { type: "setStatus", id: 1, status: "Doing" } });
    expect(status.status).toBe(200);
    yield* status.text;

    for (let i = 0; i < 3; i += 1) {
      const tick = yield* send("clock", { event: { type: "tick" } });
      expect(tick.status).toBe(200);
      yield* tick.text;
    }

    const first = yield* send("notifier", { event: { type: "notify" } });
    expect(first.status).toBe(200);
    const firstJson = (yield* first.json) as { readonly out: readonly { readonly to: string; readonly by: string }[] };
    expect(firstJson.out.length).toBeGreaterThan(0);
    expect(firstJson.out.every((note) => note.to !== "ana" && note.by === "ana")).toBe(true);

    const second = yield* send("notifier", { event: { type: "notify" } });
    expect(second.status).toBe(200);
    const secondJson = (yield* second.json) as { readonly out: readonly unknown[] };
    expect(secondJson.out).toEqual([]);

    const stateRes = yield* HttpClient.get(`${base}/api/state?room=${encodeURIComponent(room)}`, {
      headers: authHeader("ana"),
    });
    expect(stateRes.status).toBe(200);
    const stateJson = (yield* stateRes.json) as {
      readonly tracker: {
        readonly tasks: readonly { readonly id: number; readonly status: string; readonly updatedBy: string }[];
        readonly sent: readonly unknown[];
      };
      readonly projects: { readonly entries: readonly { readonly key: string }[] };
    };
    expect(stateJson.tracker.tasks.map(({ id, status, updatedBy }) => ({ id, status, updatedBy }))).toEqual([
      { id: 1, status: "Doing", updatedBy: "ana" },
    ]);
    expect(stateJson.tracker.sent.length).toBe(firstJson.out.length);
    expect(stateJson.projects.entries.map((entry) => entry.key)).toEqual(["alpha"]);

    const deleteNormal = yield* HttpClient.del(`${base}/api/state?room=${encodeURIComponent(room)}`, {
      headers: authHeader("ana"),
    });
    expect(deleteNormal.status).toBe(403);
    yield* deleteNormal.text;

    const smokeRoom = `smoke-${Date.now()}`;
    const smokeCreate = yield* HttpClient.post(`${base}/api/events?room=${encodeURIComponent(smokeRoom)}`, {
      body: HttpBody.jsonUnsafe({ event: { type: "create" } }),
      headers: authHeader("ana"),
    });
    expect(smokeCreate.status).toBe(200);
    yield* smokeCreate.text;
    const smokeDelete = yield* HttpClient.del(`${base}/api/state?room=${encodeURIComponent(smokeRoom)}`, {
      headers: authHeader("ana"),
    });
    expect(smokeDelete.status).toBe(200);
    yield* smokeDelete.text;
  }),
);

test(
  'fails closed on corrupt SQLite/KV tracker state and refreshes rotated SENDER_TOKENS (spec/tracker.md, "Story: Edit through the dashboard")',
  Effect.gen(function* () {
    expect(() =>
      parseTrackerSqlStrict(
        { tasks: "{bad", owners: "[]", last_id: 0, now: 0, last: "Clock" },
        [],
      ),
    ).toThrow(CorruptStateError);
    expect(() =>
      parseTrackerSqlStrict(undefined, [{ note: "{}" }]),
    ).toThrow(CorruptStateError);
    expect(() => parseProjectsSqlStrict({ state: "{}" })).toThrow(CorruptStateError);
    expect(() => parseLegacyDashboardStrict({ bogus: true }, undefined)).toThrow(CorruptStateError);

    const malformed = yield* Effect.promise(() => authenticateDashboardSender("{bad", "Bearer x"));
    expect(malformed).toMatchObject({ ok: false, status: 500 });
    const spaced = yield* Effect.promise(() => authenticateDashboardSender(JSON.stringify({ "tok a": "ana" }), "Bearer tok a"));
    expect(spaced).toMatchObject({ ok: false, status: 500 });

    const first = yield* Effect.promise(() =>
      authenticateDashboardSender(JSON.stringify({ "tok-1": "ana" }), "Bearer tok-1"),
    );
    expect(first).toEqual({ ok: true, by: "ana" });

    const rotatedOld = yield* Effect.promise(() =>
      authenticateDashboardSender(JSON.stringify({ "tok-2": "clock" }), "Bearer tok-1"),
    );
    expect(rotatedOld).toMatchObject({ ok: false, status: 401 });

    const rotatedNew = yield* Effect.promise(() =>
      authenticateDashboardSender(JSON.stringify({ "tok-2": "clock" }), "Bearer tok-2"),
    );
    expect(rotatedNew).toEqual({ ok: true, by: "clock" });
  }),
);
