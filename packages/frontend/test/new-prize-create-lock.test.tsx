// @vitest-environment happy-dom
// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { NETWORKS } from "@repo/settlement/kernels/networks";
import { scheduler } from "node:timers/promises";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { NewPrize } from "../src/screens/prizes/NewPrizePage.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route: Route = { kind: "PrizeNew", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const now = Math.floor(Date.now() / 1000);
const day = 86_400;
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

it("locks every start-a-prize field while the create is in flight", async () => {
  let release: (response: Response) => void = () => {};
  const held = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const fetcher: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session") return json(200, { session: { githubId: "1401", githubLogin: "octo", admin: false } });
    if (path === "/api/v1/projects")
      return json(200, { schemaVersion: "1", projects: [{ id: "parser", name: "Parser", status: "active", listingTier: "community", repositories: [{ id: "acme/parser" }] }] });
    if (path === "/api/v1/prizes" && request.method === "POST") return held;
    return json(404, { error: "not_found" });
  };
  const runtime: PageRuntime = ManagedRuntime.make(Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)));
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const created: string[] = [];
  try {
    await act(() => Promise.resolve(root.render(<NewPrize runtime={runtime} open={["base-mainnet"]} onCreated={(id) => created.push(id)} />)));
    await flush();
    const inputs = () => [...host.querySelectorAll<HTMLInputElement>("input")];
    const description = host.querySelector<HTMLTextAreaElement>("textarea");
    if (description === null || inputs().length < 7) throw new Error("form fields missing");
    await act(() => {
      setValue(inputs()[0] as HTMLInputElement, "Parser prize");
      setValue(description, "A prize for parser work merged in the window.");
      setValue(inputs()[1] as HTMLInputElement, "pars");
      return Promise.resolve();
    });
    await flush();
    const checkbox = host.querySelector<HTMLButtonElement>('button[role="checkbox"]');
    if (checkbox === null) throw new Error("repo checkbox missing");
    await act(() => Promise.resolve(checkbox.click()));
    await act(() => {
      setValue(inputs()[2] as HTMLInputElement, "100");
      setValue(inputs()[3] as HTMLInputElement, "2027-01-04");
      setValue(inputs()[4] as HTMLInputElement, "2027-02-01");
      return Promise.resolve();
    });
    await flush();
    expect(inputs().every((input) => !input.disabled)).toBe(true);
    expect(description.disabled).toBe(false);
    const submit = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Create the prize"));
    if (submit === undefined) throw new Error("submit missing");
    await act(() => Promise.resolve(submit.click()));
    await flush();
    expect(created).toEqual([]);
    expect(inputs().every((input) => input.disabled)).toBe(true);
    expect(description.disabled).toBe(true);
    const choices = [...host.querySelectorAll<HTMLButtonElement>('button[role="radio"], button[role="checkbox"]')];
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((choice) => choice.disabled)).toBe(true);
    release(
      json(201, {
        id: "pz_new",
        title: "Parser prize",
        description: "A prize for parser work merged in the window.",
        sponsor: { login: "octo", githubId: "1401" },
        repositories: [{ projectId: "parser", fullName: "acme/parser", projectStatus: "active" }],
        network: "base-mainnet",
        token: NETWORKS["base-mainnet"].assets[0]?.address ?? "",
        rule: "split",
        statedAmount: "100000000",
        windowStart: now - day,
        windowEnd: now + 7 * day,
        payoutDeadline: now + 21 * day,
        prizeId: `0x${"11".repeat(32)}`,
        status: "draft",
      }),
    );
    await flush();
    expect(created).toEqual(["pz_new"]);
    expect(inputs().every((input) => !input.disabled)).toBe(true);
    expect(description.disabled).toBe(false);
  } finally {
    act(() => root.unmount());
    host.remove();
    await runtime.dispose();
  }
});
