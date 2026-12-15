// spec/frontend/composition.md, "A focus identity refresh changes the account only through sign-in or sign-out"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { describe, expect, it } from "vitest";
import { Session, sessionLayer } from "../src/session/session.vibe";

const first = { githubId: "7", githubLogin: "octocat", admin: true };
const updated = { githubId: "7", githubLogin: "octocat-renamed", admin: false, wallet: true };

function runtimeWith(answers: ReadonlyArray<{ readonly status: number; readonly body: unknown }>) {
  let reads = 0;
  const httpLayer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.makeWith<HttpClientError.HttpClientError, never, HttpClientError.HttpClientError, never>(
      (requestEffect) =>
        Effect.map(requestEffect, (request) => {
          expect(String(request.url)).toContain("/api/v1/project-session");
          const answer = answers[Math.min(reads, answers.length - 1)] ?? { status: 500, body: {} };
          reads += 1;
          return HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } }),
          );
        }),
      (request) => Effect.succeed(request),
    ),
  );
  return ManagedRuntime.make(Layer.merge(sessionLayer, httpLayer));
}

describe("session revalidation", () => {
  it("updates the shown login, admin flag and wallet flag when the same account changes", async () => {
    const runtime = runtimeWith([
      { status: 200, body: { session: first } },
      { status: 200, body: { session: updated } },
      { status: 200, body: { session: updated } },
      { status: 500, body: { error: "internal_error", message: "Session read failed." } },
    ]);
    try {
      const initial = await runtime.runPromise(Effect.flatMap(Session, (session) => session.refresh()));
      expect(initial.view).toEqual({ status: "signedIn", session: first });

      const revalidated = await runtime.runPromise(Effect.flatMap(Session, (session) => session.refresh(true)));
      expect(revalidated.view).toEqual({ status: "signedIn", session: updated });

      const unchanged = await runtime.runPromise(Effect.flatMap(Session, (session) => session.refresh(true)));
      expect(unchanged.view).toBe(revalidated.view);

      const failed = await runtime.runPromise(Effect.flatMap(Session, (session) => session.refresh(true)));
      expect(failed.view).toBe(revalidated.view);
    } finally {
      await runtime.dispose();
    }
  });
});
