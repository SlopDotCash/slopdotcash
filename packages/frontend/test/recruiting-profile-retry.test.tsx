// @vitest-environment happy-dom
// spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { scheduler } from "node:timers/promises";
import { Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { RecruitingCard } from "../src/screens/profiles/ProfilePage.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route: Route = { kind: "Unknown", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function flush(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

describe("recruiting profile card", () => {
  it("offers a retry when the recruiting read fails instead of vanishing", async () => {
    let failing = true;
    const fetcher: typeof globalThis.fetch = (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/recruiting/profiles/octo-dev") {
        return Promise.resolve(failing ? json(500, { error: "unavailable" }) : json(200, { login: "octo-dev", optedIn: true, languages: ["TypeScript"], projects: [], note: "" }));
      }
      return Promise.resolve(json(404, { error: "not_found" }));
    };
    const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(() => Promise.resolve(root.render(<RecruitingCard runtime={runtime} login="octo-dev" signedIn isOwn={false} />)));
      await flush();
      expect(host.textContent).toContain("Recruiting status unavailable.");
      const retry = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Retry"));
      expect(retry).not.toBeUndefined();
      failing = false;
      await act(() => Promise.resolve(retry?.click()));
      await flush();
      expect(host.textContent).toContain("Open to introductions via Slop Inbox");
      expect(host.textContent).toContain("TypeScript");
    } finally {
      act(() => root.unmount());
      host.remove();
      await runtime.dispose();
    }
  });
});
