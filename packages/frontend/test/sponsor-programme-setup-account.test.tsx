// @vitest-environment happy-dom
// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"; spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { scheduler } from "node:timers/promises";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { Route } from "../gen/app.ts";
import { type PageRuntime, pageServices } from "../src/app/runtime.vibe";
import { SPONSOR_PROGRAMME_TERMS } from "../src/reads/sponsorProgrammes.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";
import { SponsorProgrammePage, safeHttps } from "../src/screens/public/SponsorProgrammePage.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const route: Route = { kind: "Unknown", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function flush(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await scheduler.wait(5);
    });
  }
}

function setValue(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

const programme = {
  id: "acme-alpha-q1", projectId: "proj-alpha", sponsorGithubId: "202", sponsorLogin: "acme-sponsor",
  sponsorName: "Acme Foundation", sponsorWebsite: null, startMonth: "2026-12", months: 3,
  monthlyBudgetMinor: "5000000000", asset: "USDC", network: "base",
  rulesUrl: "https://acme.example/rules.md", rulesSha256: "a".repeat(64),
  termsVersion: SPONSOR_PROGRAMME_TERMS.version, termsSha256: SPONSOR_PROGRAMME_TERMS.sha256, termsAcceptedAt: "2026-12-06T00:00:00.000Z",
  feeBasisPoints: 1000, depositedMinor: "0", spentMinor: "0", reallocatedMinor: "0",
  refundedMinor: "0", availableMinor: "0", outOfRotation: false, status: "active",
  createdAt: "2026-12-06T00:00:00.000Z", updatedAt: "2026-12-06T00:00:00.000Z",
};

async function openSetup() {
  let currentUser: { githubId: string; githubLogin: string; admin: boolean } | null = { githubId: "202", githubLogin: "acme-sponsor", admin: false };
  let createdBody: Record<string, unknown> | undefined;
  const fetcher: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url, "https://slop.cash").pathname;
    if (path === "/api/v1/project-session") return json(200, { session: currentUser });
    if (path === "/api/v1/projects") {
      return json(200, {
        schemaVersion: "1",
        projects: [
          { id: "proj-alpha", name: "Alpha", status: "active", listingTier: "verified", steward: { github: { actorId: "101" } } },
          { id: "proj-own", name: "Own", status: "active", listingTier: "verified", steward: { github: { actorId: "202" } } },
          { id: "proj-paused", name: "Paused", status: "paused", listingTier: "verified", steward: { github: { actorId: "101" } } },
        ],
      });
    }
    if (path === "/api/v1/sponsor-programmes" && request.method === "GET") return json(200, { programmes: [] });
    if (path === "/api/v1/sponsor-programmes" && request.method === "POST") {
      createdBody = (await request.json()) as Record<string, unknown>;
      return json(201, { programme });
    }
    return json(404, { error: "not_found" });
  };
  const runtime: PageRuntime = ManagedRuntime.make(
    Layer.provideMerge(pageServices(route), Layer.succeed(FetchHttpClient.Fetch, fetcher)),
  );
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() => Promise.resolve(root.render(<SponsorProgrammePage runtime={runtime} />)));
  await flush();
  const open = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Set up a sponsor programme"));
  await act(() => Promise.resolve(open?.click()));
  await flush();
  return {
    host, runtime, root,
    body: () => createdBody,
    switchUser: async (user: typeof currentUser) => {
      currentUser = user;
      await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("revalidate")));
      await flush();
    },
    close: async () => {
      act(() => root.unmount());
      host.remove();
      await runtime.dispose();
    },
  };
}

async function fillForm(host: HTMLElement) {
  const select = host.querySelector<HTMLSelectElement>("select");
  const name = host.querySelector<HTMLInputElement>('input[placeholder="Acme Foundation"]');
  const rulesUrl = host.querySelector<HTMLInputElement>('input[placeholder="https://acme.example/sponsor-rules-v1.md"]');
  const rulesSha = host.querySelector<HTMLInputElement>('input[placeholder="64 lowercase hex characters"]');
  const slug = host.querySelector<HTMLInputElement>('input[placeholder="acme-alpha-q1"]');
  if (!select || !name || !rulesUrl || !rulesSha || !slug) throw new Error("form fields missing");
  await act(() => {
    setValue(select, "proj-alpha");
    setValue(name, "Acme Foundation");
    setValue(rulesUrl, "https://acme.example/rules.md");
    setValue(rulesSha, "A".repeat(64));
    setValue(slug, "ACME-Alpha-Q1");
    return Promise.resolve();
  });
  const checkbox = host.querySelector<HTMLButtonElement>('button[role="checkbox"]');
  await act(() => Promise.resolve(checkbox?.click()));
  await flush();
}

describe("sponsor programme setup account isolation", () => {
  it(`creates a programme from the entered values and leaves out own and paused projects (spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules")`, async () => {
    const page = await openSetup();
    try {
      const options = [...page.host.querySelectorAll("option")].map((o) => o.value);
      expect(options).toContain("proj-alpha");
      expect(options).not.toContain("proj-own");
      expect(options).not.toContain("proj-paused");
      await fillForm(page.host);
      const submit = [...page.host.querySelectorAll("button")].find((b) => b.textContent?.includes("Sign terms and create programme"));
      expect(submit?.disabled).toBe(false);
      await act(() => Promise.resolve(submit?.click()));
      await flush();
      expect(page.body()).toMatchObject({
        id: "acme-alpha-q1", projectId: "proj-alpha", sponsorName: "Acme Foundation",
        months: 3, monthlyBudgetMinor: "5000000000", asset: "USDC", network: "base",
        rulesUrl: "https://acme.example/rules.md", rulesSha256: "a".repeat(64),
        termsVersion: SPONSOR_PROGRAMME_TERMS.version, termsSha256: SPONSOR_PROGRAMME_TERMS.sha256,
      });
      expect(page.host.textContent).toContain("created with signed terms");
    } finally {
      await page.close();
    }
  });

  it(`erases the draft and terms acceptance when the account changes (spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant")`, async () => {
    const page = await openSetup();
    try {
      await fillForm(page.host);
      expect(page.host.textContent).toContain("I sign as @acme-sponsor");
      await page.switchUser({ githubId: "303", githubLogin: "other-sponsor", admin: false });
      expect(page.host.textContent).toContain("I sign as @other-sponsor");
      const name = page.host.querySelector<HTMLInputElement>('input[placeholder="Acme Foundation"]');
      expect(name?.value).toBe("");
      const checkbox = page.host.querySelector<HTMLButtonElement>('button[role="checkbox"]');
      expect(checkbox?.getAttribute("aria-checked")).toBe("false");
      const submit = [...page.host.querySelectorAll("button")].find((b) => b.textContent?.includes("Sign terms and create programme"));
      expect(submit?.disabled).toBe(true);
    } finally {
      await page.close();
    }
  });

  it(`starts clean after sign-out and a different sign-in (spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant")`, async () => {
    const page = await openSetup();
    try {
      await fillForm(page.host);
      await page.switchUser(null);
      expect(page.host.textContent).toContain("Sign in with GitHub to sign these terms");
      await page.switchUser({ githubId: "303", githubLogin: "other-sponsor", admin: false });
      const name = page.host.querySelector<HTMLInputElement>('input[placeholder="Acme Foundation"]');
      expect(name?.value).toBe("");
      const checkbox = page.host.querySelector<HTMLButtonElement>('button[role="checkbox"]');
      expect(checkbox?.getAttribute("aria-checked")).toBe("false");
    } finally {
      await page.close();
    }
  });
});

describe("sponsor programme links (run278)", () => {
  it('a rules or website address with no host or with embedded credentials is not linked (spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules")', () => {
    expect(safeHttps("https:///")).toBeNull();
    expect(safeHttps("https://?x")).toBeNull();
    expect(safeHttps("https://user:pass@example.com/rules")).toBeNull();
    expect(safeHttps("https://user@example.com/")).toBeNull();
    expect(safeHttps("https://example.com/rules?x=1")).toBe("https://example.com/rules?x=1");
    expect(safeHttps("http://example.com/")).toBeNull();
    expect(safeHttps(null)).toBeNull();
  });
});
