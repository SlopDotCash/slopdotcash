// spec/backend/email.md, "A verification request records the requested consent and is idempotent per request key"
import { webCrypto } from "@repo/platform/crypto";
import { Effect, Layer, ManagedRuntime, Stream } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { describe, expect, it } from "vitest";
import { EmailPreferences, emailLayer } from "../src/flows/account/email.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";
import { Session } from "../src/session/session.vibe";

const unverified = { enabled: false, securityEnabled: false, enrollmentAvailable: true, pending: null, availability: "unverified" };

function bodyText(body: unknown): string {
  const record = body as { readonly _tag?: string; readonly body?: unknown };
  if (typeof record.body === "string") return record.body;
  if (record.body instanceof Uint8Array) return new TextDecoder().decode(record.body);
  return JSON.stringify(body);
}

describe("email verification request key", () => {
  it("changed fields after a failed request mint a fresh key, identical retries keep it", async () => {
    const sent: Array<Record<string, unknown>> = [];
    let verificationCalls = 0;
    const sessionLayer = Layer.succeed(Session, {
      changes: Stream.empty,
      view: () => Effect.succeed({ status: "signedOut" }),
      current: () => Effect.succeed({ githubId: "7", githubLogin: "octo", admin: false }),
      refresh: () => Effect.succeed({ current: true, view: { status: "signedOut" } }),
      clear: () => Effect.void,
    });
    const browserLayer = Layer.succeed(BrowserSession, {
      observe: () => Effect.succeed({ status: "signedOut" }),
      signOut: () => Effect.void,
      sessionEnded: () => Effect.void,
      navigate: () => Effect.succeed(true),
      compose: () => Effect.succeed(true),
      saveReturn: () => Effect.succeed(true),
      returnPath: () => Effect.succeed("/"),
      lifetime: () => Effect.succeed({ actorId: 7, epoch: 1 }),
      acceptPrivate: () => Effect.succeed(true),
      onAccountChange: () => Effect.void,
    });
    const httpLayer = Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.makeWith<HttpClientError.HttpClientError, never, HttpClientError.HttpClientError, never>(
        (requestEffect) =>
          Effect.map(requestEffect, (request) => {
            if (request.url.endsWith("/verification")) {
              verificationCalls += 1;
              sent.push(JSON.parse(bodyText(request.body)) as Record<string, unknown>);
              const failed = verificationCalls <= 4;
              return HttpClientResponse.fromWeb(
                request,
                new Response(JSON.stringify(failed ? { error: "unavailable", message: "down" } : unverified), {
                  status: failed ? 503 : 202,
                  headers: { "content-type": "application/json" },
                }),
              );
            }
            return HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify(unverified), { status: 200, headers: { "content-type": "application/json" } }),
            );
          }),
        (request) => Effect.succeed(request),
      ),
    );
    const runtime = ManagedRuntime.make(Layer.provideMerge(emailLayer, Layer.mergeAll(sessionLayer, browserLayer, httpLayer, webCrypto)));
    try {
      await runtime.runPromise(
        Effect.gen(function* () {
          const panel = yield* EmailPreferences;
          yield* panel.load();
          yield* panel.requestVerification({ email: "first@example.com", enabled: true, securityEnabled: false });
          yield* panel.requestVerification({ email: "first@EXAMPLE.COM", enabled: true, securityEnabled: false });
          yield* panel.editAddress();
          yield* panel.requestVerification({ email: "first@example.com", enabled: true, securityEnabled: false });
          yield* panel.requestVerification({ email: "First@example.com", enabled: true, securityEnabled: false });
          yield* panel.requestVerification({ email: "second@example.com", enabled: true, securityEnabled: false });
        }),
      );
    } finally {
      await runtime.dispose();
    }
    expect(sent).toHaveLength(5);
    expect(sent[1]?.idempotencyKey).toBe(sent[0]?.idempotencyKey);
    expect(sent[2]?.idempotencyKey).toBe(sent[0]?.idempotencyKey);
    expect(sent[3]?.idempotencyKey).not.toBe(sent[0]?.idempotencyKey);
    expect(sent[4]?.idempotencyKey).not.toBe(sent[3]?.idempotencyKey);
  });
});
