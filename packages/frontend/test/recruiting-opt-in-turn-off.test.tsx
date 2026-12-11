// @vitest-environment happy-dom
// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in on account settings"
import { scheduler } from "node:timers/promises";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { RecruitingOptIn } from "../src/screens/account/RecruitingOptIn.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function flush(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

function setValue(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

const disclosure =
  "Turning this on lists your public GitHub login, languages, and projects in the recruiting directory and lets signed-in employers send introduction requests to your Slop Inbox. Slop never shares your email address and sends no recruiting emails.";
const languagePattern = /^[A-Za-z0-9][A-Za-z0-9 .+#/-]{0,31}$/u;

async function openForm() {
  let state = {
    optedIn: true,
    disclosure,
    languages: ["TypeScript", "Rust"] as ReadonlyArray<string>,
    projects: ["slop"] as ReadonlyArray<string>,
    note: "Open to protocol roles",
    updatedAt: "2026-12-06T01:00:00.000Z" as string | null,
  };
  const bodies: Array<Record<string, unknown>> = [];
  const fetcher: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session") return json(200, { session: { githubId: "7", githubLogin: "octo", admin: false } });
    if (path === "/api/v1/recruiting/opt-in" && request.method === "GET") return json(200, state);
    if (path === "/api/v1/recruiting/opt-in" && request.method === "POST") {
      const body = (await request.json()) as { optedIn: boolean; languages?: string[]; projects?: string[]; note?: string };
      bodies.push(body);
      if (body.languages !== undefined && (body.languages.length > 10 || !body.languages.every((entry) => languagePattern.test(entry)))) {
        return json(400, { error: "invalid_request", message: "languages must contain at most 10 valid language names." });
      }
      state = {
        ...state,
        optedIn: body.optedIn,
        languages: body.languages ?? state.languages,
        projects: body.projects ?? state.projects,
        note: body.note ?? state.note,
        updatedAt: "2026-12-07T01:00:00.000Z",
      };
      return json(200, state);
    }
    return json(404, { error: "not_found" });
  };
  const runtime: PageRuntime = ManagedRuntime.make(
    Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
  );
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() => Promise.resolve(root.render(<RecruitingOptIn runtime={runtime} githubId="7" />)));
  await flush();
  return {
    host,
    bodies,
    close: async () => {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
      await runtime.dispose();
    },
  };
}

describe("recruiting opt-in turn off", () => {
  it("turns off even when the unsaved draft would be refused, keeping the saved profile", async () => {
    const form = await openForm();
    try {
      expect(form.host.textContent).toContain("Status: opted in");
      const languages = form.host.querySelectorAll("input")[0];
      await act(() => {
        setValue(languages, ".NET");
        return Promise.resolve();
      });
      const turnOff = [...form.host.querySelectorAll("button")].find((button) => button.textContent?.includes("Turn off"));
      await act(() => Promise.resolve(turnOff?.click()));
      await flush();
      expect(form.bodies).toEqual([{ optedIn: false }]);
      expect(form.host.textContent).toContain("Status: off");
      expect(form.host.textContent).toContain("Recruiting opt-in turned off.");
      expect([...form.host.querySelectorAll("input")].map((input) => input.value)).toEqual([
        "TypeScript, Rust",
        "slop",
        "Open to protocol roles",
      ]);
    } finally {
      await form.close();
    }
  });
});
