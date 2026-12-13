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
import { initial, maxActions, type Actor } from "../gen/assistant.ts";
import {
  CorruptStateError,
  authenticateAssistantSender,
  loadAssistantColdStateStrict,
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
  "serves inspector page, health check, requires auth on /api/state, and rejects forged sender or cross-actor spoofing in local workerd",
  Effect.gen(function* () {
    const { url, senderTokens } = yield* stack;
    expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
    const page = yield* HttpClient.get(url);
    expect(page.status).toBe(200);
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["x-frame-options"]).toBe("DENY");
    expect(yield* page.text).toContain("Vibestack Assistant Example");
    const health = yield* HttpClient.get(`${url}/api/health`);
    expect(health.status).toBe(200);
    expect(yield* health.json).toEqual({ ok: true, example: "assistant" });

    const base = url.replace(/\/$/, "");
    const personAuth = { authorization: `Bearer ${Redacted.value(senderTokens.Person)}` };

    const unauthState = yield* HttpClient.get(`${base}/api/state?session=atomic-check`);
    expect(unauthState.status).toBe(401);
    yield* unauthState.text;

    const wrongContentType = yield* HttpClient.post(`${base}/api/hear?session=atomic-check`, {
      body: HttpBody.text("plain"),
      headers: personAuth,
    });
    expect(wrongContentType.status).toBe(415);
    yield* wrongContentType.text;

    const forged = yield* HttpClient.post(`${base}/api/hear?session=forged-check`, {
      body: HttpBody.jsonUnsafe({ event: { type: "load", page: "Genuine" }, by: "World" }),
      headers: personAuth,
    });
    expect(forged.status).toBe(400);
    yield* forged.text;

    const spoofedWorldAndAgent = yield* HttpClient.post(`${base}/api/hear?session=atomic-check`, {
      body: HttpBody.jsonUnsafe({
        saveCard: "4111-NEVER-SAVE",
        said: "begin",
        page: "Genuine",
        bills: [75],
        choices: ["Lookup", "Review", "Fill", "Pay"],
      }),
      headers: personAuth,
    });
    expect(spoofedWorldAndAgent.status).toBe(403);
    yield* spoofedWorldAndAgent.text;

    const invalidSaid = yield* HttpClient.post(`${base}/api/hear?session=atomic-check`, {
      body: HttpBody.jsonUnsafe({ saveCard: "4111-NEVER-SAVE", said: "not-valid" }),
      headers: personAuth,
    });
    expect(invalidSaid.status).toBe(400);
    yield* invalidSaid.text;
    const conflictSaid = yield* HttpClient.post(`${base}/api/hear?session=atomic-check`, {
      body: HttpBody.jsonUnsafe({ saveCard: "4111-NEVER-SAVE", said: "confirm" }),
      headers: personAuth,
    });
    expect(conflictSaid.status).toBe(409);
    yield* conflictSaid.text;
    const atomicState = yield* HttpClient.get(`${base}/api/state?session=atomic-check`, {
      headers: personAuth,
    });
    expect(atomicState.status).toBe(200);
    expect(yield* atomicState.json).toMatchObject({ cardSaved: false });
  }),
);

test(
  'enforces per-actor authorization, bounded budget, secret non-leakage, and genuine-page payment confirmation in SQLite DO (spec/assistant.md, "Who sends an event")',
  Effect.gen(function* () {
    const { url, senderTokens } = yield* stack;
    const base = url.replace(/\/$/, "");
    const session = `test-${Date.now()}`;
    const secretCard = "4111-SECRET-DO-NOT-LEAK";
    const token = (sender: Actor) => Redacted.value(senderTokens[sender]);
    const hear = (body: unknown, bearer?: string, at = session) =>
      HttpClient.post(`${base}/api/hear?session=${encodeURIComponent(at)}`, {
        body: HttpBody.jsonUnsafe(body),
        headers: bearer === undefined ? {} : { authorization: `Bearer ${bearer}` },
      });
    const stateAt = (at: string) =>
      HttpClient.get(`${base}/api/state?session=${encodeURIComponent(at)}`, {
        headers: { authorization: `Bearer ${token("Person")}` },
      }).pipe(
        Effect.flatMap((response) => response.json),
        Effect.map(
          (body) =>
            body as {
              readonly phase: string;
              readonly cardSaved: boolean;
              readonly bill: { readonly paid: boolean; readonly reviewed: boolean; readonly amount: number };
            },
        ),
      );

    const signIn = `sign-in-${Date.now()}`;
    for (const stranger of [undefined, "not-a-token"]) {
      const refused = yield* hear({ event: { type: "begin" } }, stranger, signIn);
      expect(refused.status).toBe(401);
      expect(yield* refused.json).toEqual({ ok: false, error: "sign in with a sender token" });
    }
    const claimed = yield* hear({ event: { type: "begin" }, by: "Person" }, token("World"), signIn);
    expect(claimed.status).toBe(400);
    expect(yield* claimed.json).toEqual({
      ok: false,
      error: "the sender comes from sign-in, never from the body",
    });
    const worldBegins = yield* hear({ event: { type: "begin" } }, token("World"), signIn);
    expect(worldBegins.status).toBe(409);
    expect(yield* worldBegins.json).toEqual({ ok: false, error: "World may not begin in phase Idle" });
    const worldSavesCard = yield* hear({ saveCard: secretCard }, token("World"), signIn);
    expect(worldSavesCard.status).toBe(409);
    expect(yield* worldSavesCard.json).toEqual({ ok: false, error: "World may not saveCard in phase Idle" });
    expect(yield* stateAt(signIn)).toMatchObject({ phase: "Idle", cardSaved: false });
    const personLoads = yield* hear({ event: { type: "load", page: "Genuine" } }, token("Person"), signIn);
    expect(personLoads.status).toBe(409);
    yield* personLoads.text;
    const personBegins = yield* hear({ event: { type: "begin" } }, token("Person"), signIn);
    expect(personBegins.status).toBe(200);
    expect(((yield* personBegins.json) as { readonly state: { readonly phase: string } }).state.phase).toBe(
      "Planning",
    );

    const saveAndBegin = yield* hear({ saveCard: secretCard, said: "begin" }, token("Person"));
    expect(saveAndBegin.status).toBe(200);
    const saveAndBeginText = yield* saveAndBegin.text;
    expect(saveAndBeginText).not.toContain(secretCard);

    const loadLookalike = yield* hear({ event: { type: "load", page: "Lookalike" } }, token("World"));
    expect(loadLookalike.status).toBe(200);
    yield* loadLookalike.text;

    const lookup = yield* hear({ event: { type: "choose", choice: "Lookup" } }, token("Agent"));
    expect(lookup.status).toBe(200);
    yield* lookup.text;

    const reply = yield* hear({ event: { type: "reply", request: 1, amount: 75 } }, token("World"));
    expect(reply.status).toBe(200);
    yield* reply.text;

    const review = yield* hear({ event: { type: "choose", choice: "Review" } }, token("Agent"));
    expect(review.status).toBe(200);
    yield* review.text;

    const fillLookalike = yield* hear({ event: { type: "choose", choice: "Fill" } }, token("Agent"));
    expect(fillLookalike.status).toBe(200);
    const fillLookalikeText = yield* fillLookalike.text;
    expect(fillLookalikeText).not.toContain(secretCard);

    const finish1 = yield* hear({ event: { type: "choose", choice: "Finish" } }, token("Agent"));
    expect(finish1.status).toBe(200);
    const turn1Body = (yield* finish1.json) as {
      readonly ok: boolean;
      readonly state: {
        readonly phase: string;
        readonly budget: number;
        readonly cardSaved: boolean;
        readonly bill: { readonly amount: number; readonly reviewed: boolean; readonly paid: boolean };
        readonly done: readonly { readonly tag: string }[];
      };
    };
    expect(turn1Body.ok).toBe(true);
    expect(turn1Body.state.cardSaved).toBe(true);
    expect(turn1Body.state.budget).toBeGreaterThanOrEqual(0);
    expect(turn1Body.state.budget).toBeLessThanOrEqual(maxActions);
    expect(turn1Body.state.bill.reviewed).toBe(true);
    expect(turn1Body.state.bill.paid).toBe(false);
    expect(turn1Body.state.done.some((entry) => entry.tag === "Filled")).toBe(false);

    const begin2 = yield* hear({ said: "begin" }, token("Person"));
    expect(begin2.status).toBe(200);
    yield* begin2.text;
    const loadGenuine = yield* hear({ event: { type: "load", page: "Genuine" } }, token("World"));
    expect(loadGenuine.status).toBe(200);
    yield* loadGenuine.text;
    const fillGenuine = yield* hear({ event: { type: "choose", choice: "Fill" } }, token("Agent"));
    expect(fillGenuine.status).toBe(200);
    expect(yield* fillGenuine.text).not.toContain(secretCard);
    const ackFill = yield* hear({ event: { type: "acknowledge", delivery: 1 } }, token("World"));
    expect(ackFill.status).toBe(200);
    expect(yield* ackFill.text).not.toContain(secretCard);
    const payAsk = yield* hear({ event: { type: "choose", choice: "Pay" } }, token("Agent"));
    expect(payAsk.status).toBe(200);
    expect(((yield* payAsk.json) as { readonly state: { readonly phase: string } }).state.phase).toBe("Asking");

    const agentConfirms = yield* hear({ said: "confirm" }, token("Agent"));
    expect(agentConfirms.status).toBe(409);
    expect(yield* agentConfirms.json).toEqual({ ok: false, error: "Agent may not confirm in phase Asking" });
    expect(yield* stateAt(session)).toMatchObject({ phase: "Asking", bill: { paid: false } });

    const confirm = yield* hear({ said: "confirm" }, token("Person"));
    expect(confirm.status).toBe(200);
    expect(yield* confirm.text).not.toContain(secretCard);
    const ackSubmit = yield* hear({ event: { type: "acknowledge", delivery: 2 } }, token("World"));
    expect(ackSubmit.status).toBe(200);
    expect(yield* ackSubmit.text).not.toContain(secretCard);
    const finish2 = yield* hear({ event: { type: "choose", choice: "Finish" } }, token("Agent"));
    expect(finish2.status).toBe(200);
    yield* finish2.text;

    const persisted = yield* HttpClient.get(
      `${base}/api/state?session=${encodeURIComponent(session)}`,
      { headers: { authorization: `Bearer ${token("Person")}` } },
    );
    expect(persisted.status).toBe(200);
    const persistedText = yield* persisted.text;
    expect(persistedText).not.toContain(secretCard);
    const persistedBody = JSON.parse(persistedText) as {
      readonly bill: { readonly paid: boolean; readonly amount: number };
      readonly charged: number;
      readonly delivered: number;
      readonly done: readonly { readonly tag: string }[];
    };
    expect(persistedBody.bill.paid).toBe(true);
    expect(persistedBody.bill.amount).toBe(75);
    expect(persistedBody.charged).toBe(1);
    expect(persistedBody.delivered).toBe(2);
    expect(persistedBody.done.some((entry) => entry.tag === "Submitted")).toBe(true);

    const deleteNormal = yield* HttpClient.del(`${base}/api/state?session=${encodeURIComponent(session)}`, {
      headers: { authorization: `Bearer ${token("Person")}` },
    });
    expect(deleteNormal.status).toBe(403);
    yield* deleteNormal.text;

    const smokeSession = `smoke-${Date.now()}`;
    const smokeBegin = yield* hear({ said: "begin" }, token("Person"), smokeSession);
    expect(smokeBegin.status).toBe(200);
    yield* smokeBegin.text;
    const smokeDelete = yield* HttpClient.del(`${base}/api/state?session=${encodeURIComponent(smokeSession)}`, {
      headers: { authorization: `Bearer ${token("Person")}` },
    });
    expect(smokeDelete.status).toBe(200);
    yield* smokeDelete.text;
  }),
);

test(
  'fails closed on corrupt persisted assistant state, applies restart on cold load, and refreshes rotated SENDER_TOKENS (spec/assistant.md, "A restart loses what was in memory and keeps what was saved")',
  Effect.gen(function* () {
    expect(() => loadAssistantColdStateStrict({ bogus: true }, [], [], undefined, undefined)).toThrow(CorruptStateError);
    expect(() => loadAssistantColdStateStrict(undefined, [{ entry: "{bad" }], [], undefined, undefined)).toThrow(
      CorruptStateError,
    );
    expect(() =>
      loadAssistantColdStateStrict(initial, [{ entry: JSON.stringify({ tag: "Unknown" }) }], [], undefined, undefined),
    ).toThrow(CorruptStateError);
    expect(() => loadAssistantColdStateStrict(initial, [], [{ delivery: 0 }], undefined, undefined)).toThrow(
      CorruptStateError,
    );
    expect(() =>
      loadAssistantColdStateStrict(
        initial,
        [{ entry: JSON.stringify({ tag: "Submitted", page: "Genuine", amount: -5 }) }],
        [],
        undefined,
        undefined,
      ),
    ).toThrow(CorruptStateError);

    const midTurn = {
      ...initial,
      phase: "Planning" as const,
      budget: 3,
      page: "Genuine" as const,
      waiting: true,
      request: 2,
    };
    const cold = loadAssistantColdStateStrict(midTurn, [], [], undefined, undefined);
    expect(cold.restarted).toBe(true);
    expect(cold.state).toMatchObject({
      phase: "Idle",
      budget: 0,
      page: "Unknown",
      waiting: false,
      request: 2,
    });

    const malformed = yield* Effect.promise(() => authenticateAssistantSender("{bad", "Bearer x"));
    expect(malformed).toMatchObject({ ok: false, status: 500 });

    const first = yield* Effect.promise(() =>
      authenticateAssistantSender(JSON.stringify({ "tok-a": "Person" }), "Bearer tok-a"),
    );
    expect(first).toEqual({ ok: true, by: "Person" });

    const rotatedOld = yield* Effect.promise(() =>
      authenticateAssistantSender(JSON.stringify({ "tok-b": "World" }), "Bearer tok-a"),
    );
    expect(rotatedOld).toMatchObject({ ok: false, status: 401 });

    const rotatedNew = yield* Effect.promise(() =>
      authenticateAssistantSender(JSON.stringify({ "tok-b": "World" }), "Bearer tok-b"),
    );
    expect(rotatedNew).toEqual({ ok: true, by: "World" });
  }),
);
