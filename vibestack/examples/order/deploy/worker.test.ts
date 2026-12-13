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
  authenticateOrderSender,
  parseOrderEventRowsStrict,
  parseStoredOrderLogStrict,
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
  "serves inspector page and health check with security headers in local workerd",
  Effect.gen(function* () {
    const { url } = yield* stack;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    const page = yield* HttpClient.get(url);
    expect(page.status).toBe(200);
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["x-frame-options"]).toBe("DENY");
    expect(yield* page.text).toContain("Vibestack Order Example");
    const health = yield* HttpClient.get(`${url}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(yield* health.json).toEqual({ ok: true, example: "order" });
    const badEncoded = yield* HttpClient.get(`${url}/api/orders/%E0%A4%A`);
    expect(badEncoded.status).toBe(400);
    yield* badEncoded.text;
  }),
);

test(
  "persists verified order transitions and rejects overpayment in SQLite DO",
  Effect.gen(function* () {
    const { url, senderTokens } = yield* stack;
    const base = url.replace(/\/$/, "");
    const id = `order-${Date.now()}`;

    const post = (step: string, body: unknown, headers: Record<string, string> = {}) =>
      HttpClient.post(`${base}/api/orders/${id}/${step}`, { body: HttpBody.jsonUnsafe(body), headers });
    const send = ({ type, ...carried }: { type: string; [field: string]: unknown }, by: keyof typeof senderTokens) =>
      post(type, carried, { authorization: `Bearer ${Redacted.value(senderTokens[by])}` });

    const unsigned = yield* post("addItem", { qty: 3 });
    expect(unsigned.status).toBe(401);
    yield* unsigned.text;
    const forged = yield* post("addItem", { qty: 3 }, { authorization: "Bearer forged" });
    expect(forged.status).toBe(401);
    yield* forged.text;
    const noRoute = yield* send({ type: "events" }, "Shopper");
    expect(noRoute.status).toBe(404);
    yield* noRoute.text;
    const otherMethod = yield* HttpClient.get(`${base}/api/orders/${id}/addItem`);
    expect(otherMethod.status).toBe(405);
    expect(otherMethod.headers.allow).toBe("POST");
    yield* otherMethod.text;
    const wrongContentType = yield* HttpClient.post(`${base}/api/orders/${id}/addItem`, {
      body: HttpBody.text("plain"),
      headers: { authorization: `Bearer ${Redacted.value(senderTokens.Shopper)}` },
    });
    expect(wrongContentType.status).toBe(415);
    yield* wrongContentType.text;
    const bodySender = yield* post(
      "addItem",
      { qty: 3, by: "Staff" },
      { authorization: `Bearer ${Redacted.value(senderTokens.Shopper)}` },
    );
    expect(bodySender.status).toBe(400);
    expect(yield* bodySender.json).toMatchObject({ ok: false, error: "the sender comes from sign-in, not from the body" });

    const add = yield* send({ type: "addItem", qty: 3 }, "Shopper");
    expect(add.status).toBe(200);
    expect(yield* add.json).toMatchObject({
      ok: true,
      order: { status: "Draft", units: 3, due: 15, paid: 0 },
      balance: 15,
    });

    const submit = yield* send({ type: "submit" }, "Shopper");
    expect(submit.status).toBe(200);
    yield* submit.text;

    const shopperHold = yield* send({ type: "hold" }, "Shopper");
    expect(shopperHold.status).toBe(403);
    expect(yield* shopperHold.json).toMatchObject({ ok: false, error: "/api/orders/:id/hold is sent as Staff" });

    const hold = yield* send({ type: "hold" }, "Staff");
    expect(hold.status).toBe(200);
    expect(yield* hold.json).toMatchObject({
      ok: true,
      order: { status: "OnHold", units: 3, due: 15, paid: 0 },
      balance: 15,
    });

    const payWhileHeld = yield* send({ type: "pay", amount: 5 }, "Shopper");
    expect(payWhileHeld.status).toBe(409);
    yield* payWhileHeld.text;

    const release = yield* send({ type: "release" }, "Staff");
    expect(release.status).toBe(200);
    yield* release.text;

    const overpay = yield* send({ type: "pay", amount: 20 }, "Shopper");
    expect(overpay.status).toBe(409);
    yield* overpay.text;

    const payFull = yield* send({ type: "pay", amount: 15 }, "Shopper");
    expect(payFull.status).toBe(200);
    expect(yield* payFull.json).toMatchObject({
      ok: true,
      order: { status: "Paid", units: 3, due: 15, paid: 15 },
      balance: 0,
    });

    const persisted = yield* HttpClient.get(`${base}/api/orders/${id}`);
    expect(persisted.status).toBe(200);
    expect(yield* persisted.json).toMatchObject({
      id,
      order: { status: "Paid", units: 3, due: 15, paid: 15 },
      balance: 0,
    });

    const deleteNormal = yield* HttpClient.del(`${base}/api/orders/${id}`, {
      headers: { authorization: `Bearer ${Redacted.value(senderTokens.Staff)}` },
    });
    expect(deleteNormal.status).toBe(403);
    yield* deleteNormal.text;

    const smokeId = `smoke-${Date.now()}`;
    const smokeAdd = yield* HttpClient.post(`${base}/api/orders/${smokeId}/addItem`, {
      body: HttpBody.jsonUnsafe({ qty: 1 }),
      headers: { authorization: `Bearer ${Redacted.value(senderTokens.Shopper)}` },
    });
    expect(smokeAdd.status).toBe(200);
    yield* smokeAdd.text;
    const purged = yield* HttpClient.del(`${base}/api/orders/${smokeId}`, {
      headers: { authorization: `Bearer ${Redacted.value(senderTokens.Shopper)}` },
    });
    expect(purged.status).toBe(200);
    yield* purged.text;
    const afterPurge = yield* HttpClient.get(`${base}/api/orders/${smokeId}`);
    expect(afterPurge.status).toBe(200);
    expect(yield* afterPurge.json).toMatchObject({
      id: smokeId,
      order: { status: "Draft", units: 0, due: 0, paid: 0 },
      balance: 0,
      log: [],
    });
  }),
);

test(
  'fails closed on corrupt persisted order logs and refreshes rotated SENDER_TOKENS (spec/index.md, "Story: Check out")',
  Effect.gen(function* () {
    expect(() => parseOrderEventRowsStrict([{ event: "{not-json", by_role: "Shopper" }])).toThrow(CorruptStateError);
    expect(() => parseOrderEventRowsStrict([{ event: JSON.stringify({ type: "bogus" }), by_role: "Shopper" }])).toThrow(
      CorruptStateError,
    );
    expect(() => parseStoredOrderLogStrict({ not: "an array" })).toThrow(CorruptStateError);
    expect(() => parseStoredOrderLogStrict([{ event: { type: "submit" }, by: "Stranger" }])).toThrow(CorruptStateError);

    const malformed = yield* Effect.promise(() => authenticateOrderSender("{bad", "Bearer x"));
    expect(malformed).toMatchObject({ ok: false, status: 500 });
    const spaced = yield* Effect.promise(() => authenticateOrderSender(JSON.stringify({ "tok a": "Shopper" }), "Bearer tok a"));
    expect(spaced).toMatchObject({ ok: false, status: 500 });

    const first = yield* Effect.promise(() =>
      authenticateOrderSender(JSON.stringify({ "tok-a": "Shopper" }), "Bearer tok-a"),
    );
    expect(first).toEqual({ ok: true, role: "Shopper" });

    const rotatedOld = yield* Effect.promise(() =>
      authenticateOrderSender(JSON.stringify({ "tok-b": "Staff" }), "Bearer tok-a"),
    );
    expect(rotatedOld).toMatchObject({ ok: false, status: 401 });

    const rotatedNew = yield* Effect.promise(() =>
      authenticateOrderSender(JSON.stringify({ "tok-b": "Staff" }), "Bearer tok-b"),
    );
    expect(rotatedNew).toEqual({ ok: true, role: "Staff" });
  }),
);
