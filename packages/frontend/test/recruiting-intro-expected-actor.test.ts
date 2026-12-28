// @vitest-environment happy-dom
// spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { requestRecruitingIntro } from "../src/screens/account/recruitingApi.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";

const route: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("recruiting introduction expected actor", () => {
  it("names the signed-in account the form was shown to, so an account switch cannot send it as someone else (spec/backend/recruitingOptIn.md, \"Introductions reach only opted-in open contributors through Slop Inbox with zero emails\")", async () => {
    const seen: Array<{ path: string; expected: string | null }> = [];
    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return json(200, { session: { githubId: "7", githubLogin: "octo", admin: false } });
      seen.push({ path, expected: request.headers.get("x-slop-expected-github-id") });
      if (path === "/api/v1/recruiting/introductions") {
        return json(200, { id: "intro-1", targetLogin: "alice", deliveredVia: "inbox", createdAt: "2026-12-29T01:00:00.000Z" });
      }
      return json(404, { error: "not_found" });
    };
    const runtime: PageRuntime = ManagedRuntime.make(
      Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
    );
    try {
      await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
      const answer = await runtime
        .runPromise(requestRecruitingIntro({ targetLogin: "alice", company: "Acme", roleTitle: "Staff Engineer", message: "Hello" }, "7"))
        .catch((error: unknown) => error);
      expect(seen).toEqual([{ path: "/api/v1/recruiting/introductions", expected: "7" }]);
      expect(answer).toMatchObject({ targetLogin: "alice" });
    } finally {
      await runtime.dispose();
    }
  });
});
