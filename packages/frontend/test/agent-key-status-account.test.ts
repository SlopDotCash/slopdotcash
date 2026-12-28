// @vitest-environment happy-dom
// spec/contributor/agentKey.md, "An account holds at most one agent key in use, and creating one revokes the previous"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { agentKeyReadKey, loadAgentKeyStatus } from "../src/flows/account/agentKey.vibe";

const route: Route = { kind: "Sponsors", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("agent key status account", () => {
  it("names the account whose key status is read, and keys the private read by that account (spec/frontend/navigation.md, \"A private read belongs to the current account and navigation lifetime\")", async () => {
    const seen: Array<{ path: string; expected: string | null }> = [];
    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      seen.push({ path, expected: request.headers.get("x-slop-expected-github-id") });
      if (path === "/api/v1/agent-key") return Promise.resolve(json(200, { key: null }));
      return Promise.resolve(json(404, { error: "not_found" }));
    };
    const runtime: PageRuntime = ManagedRuntime.make(
      Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
    );
    try {
      const status = await runtime.runPromise(loadAgentKeyStatus("7"));
      expect(status).toEqual({ key: null });
      expect(seen).toEqual([{ path: "/api/v1/agent-key", expected: "7" }]);
      expect(agentKeyReadKey("7")).not.toBe(agentKeyReadKey("8"));
      expect(agentKeyReadKey("7")).toBe(agentKeyReadKey("7"));
    } finally {
      await runtime.dispose();
    }
  });
});
