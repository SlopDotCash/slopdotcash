// @vitest-environment happy-dom
// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { submitExecuteSponsorIntent, submitSponsorProgramme } from "../src/reads/sponsorProgrammes.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";

const route: Route = { kind: "Sponsors", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const programme = {
  id: "acme-alpha",
  projectId: "alpha",
  sponsorGithubId: "7",
  sponsorLogin: "octo",
  sponsorName: "Acme Foundation",
  sponsorWebsite: null,
  startMonth: "2027-01",
  months: 3,
  monthlyBudgetMinor: "5000000000",
  asset: "USDC",
  network: "base",
  rulesUrl: "https://acme.example/rules.md",
  rulesSha256: "a".repeat(64),
  termsVersion: "v1",
  termsSha256: "b".repeat(64),
  termsAcceptedAt: "2026-12-29T02:30:00.000Z",
  feeBasisPoints: 500,
  depositedMinor: "0",
  spentMinor: "0",
  reallocatedMinor: "0",
  refundedMinor: "0",
  availableMinor: "0",
  outOfRotation: false,
  status: "active",
  createdAt: "2026-12-29T02:30:00.000Z",
  updatedAt: "2026-12-29T02:30:00.000Z",
};

describe("sponsor programme writes expected actor", () => {
  it("names the account that signed the terms, so an account switch cannot bind another sponsor (spec/backend/sponsorProgrammes.md, \"A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms\")", async () => {
    const seen: Array<{ path: string; expected: string | null }> = [];
    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return Promise.resolve(json(200, { session: { githubId: "7", githubLogin: "octo", admin: false } }));
      seen.push({ path, expected: request.headers.get("x-slop-expected-github-id") });
      if (path === "/api/v1/sponsor-programmes") return Promise.resolve(json(200, { programme }));
      if (path === "/api/v1/sponsor-programmes/acme-alpha/intents/intent-1/execute") {
        return Promise.resolve(json(200, {
          programme,
          intent: {
            id: "intent-1",
            programmeId: "acme-alpha",
            kind: "refund",
            amountMinor: "1000000",
            targetProjectId: null,
            status: "executed",
            note: "",
            createdAt: "2026-12-29T02:30:00.000Z",
            resolvedAt: "2026-12-29T02:31:00.000Z",
          },
          receipt: null,
        }));
      }
      return Promise.resolve(json(404, { error: "not_found" }));
    };
    const runtime: PageRuntime = ManagedRuntime.make(
      Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
    );
    try {
      await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
      const created = await runtime
        .runPromise(
          submitSponsorProgramme(
            {
              projectId: "alpha",
              sponsorName: "Acme Foundation",
              sponsorWebsite: null,
              startMonth: "2027-01",
              months: 3,
              monthlyBudgetMinor: "5000000000",
              asset: "USDC",
              network: "base",
              rulesUrl: "https://acme.example/rules.md",
              rulesSha256: "a".repeat(64),
              termsVersion: "v1",
              termsSha256: "b".repeat(64),
            },
            "7",
          ),
        )
        .catch((error: unknown) => error);
      const executed = await runtime
        .runPromise(submitExecuteSponsorIntent("acme-alpha", "intent-1", "7"))
        .catch((error: unknown) => error);
      expect(seen).toEqual([
        { path: "/api/v1/sponsor-programmes", expected: "7" },
        { path: "/api/v1/sponsor-programmes/acme-alpha/intents/intent-1/execute", expected: "7" },
      ]);
      expect(created).toMatchObject({ programme: { id: "acme-alpha", sponsorGithubId: "7" } });
      expect(executed).toMatchObject({ intent: { id: "intent-1", status: "executed" } });
    } finally {
      await runtime.dispose();
    }
  });
});
