// @vitest-environment happy-dom
// spec/backend/wantedItems.md, "Story: Post the work a project wants on Slop"; spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { scheduler } from "node:timers/promises";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";
import type { ManagedManifest } from "../src/screens/setup/update/manifest.schema.ts";
import { WantedWork } from "../src/screens/setup/update/WantedWork.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route: Route = { kind: "Account", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function flush(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("wanted work add keeps newer typing", () => {
  it("does not erase the next item typed while the add is in flight", async () => {
    let release: (() => void) | undefined;
    const fetcher: typeof globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url, "https://slop.cash").pathname;
      if (path === "/api/v1/project-session") return json(200, { session: { githubId: "7", githubLogin: "octo", admin: false } });
      if (path === "/api/v1/projects/demo/wanted" && request.method === "GET") return json(200, { projectId: "demo", items: [] });
      if (path === "/api/v1/projects/demo/wanted" && request.method === "POST") {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return json(200, {
          number: 1,
          repository: "octo/demo",
          title: "First item",
          description: "First description",
          link: "https://slop.cash/projects/demo#wanted-1",
          state: "open",
          createdAt: "2026-12-29T00:00:00.000Z",
        });
      }
      return json(404, { error: "not_found" });
    };
    const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
    await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const manifest = { id: "demo", slug: "demo", repositories: [{ id: "octo/demo", githubUrl: "https://github.com/octo/demo" }] } as unknown as ManagedManifest;
    try {
      await act(() => Promise.resolve(root.render(<WantedWork runtime={runtime} manifest={manifest} actorId="7" onAccessLost={() => {}} />)));
      await flush();
      const title = host.querySelector<HTMLInputElement>('input[name="wantedTitle"]');
      const description = host.querySelector<HTMLTextAreaElement>('textarea[name="wantedDescription"]');
      expect(title).not.toBeNull();
      expect(description).not.toBeNull();
      await act(() => {
        if (title) setValue(title, "First item");
        if (description) setValue(description, "First description");
        return Promise.resolve();
      });
      const add = [...host.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Add");
      await act(() => Promise.resolve(add?.click()));
      await flush(2);
      await act(() => {
        if (title) setValue(title, "Next item");
        if (description) setValue(description, "Next description");
        return Promise.resolve();
      });
      await act(() => {
        release?.();
        return Promise.resolve();
      });
      await flush();
      expect(host.textContent).toContain("First item");
      expect(title?.value).toBe("Next item");
      expect(description?.value).toBe("Next description");
    } finally {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
      await runtime.dispose();
    }
  });
});
