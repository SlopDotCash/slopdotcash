// @vitest-environment happy-dom
// spec/security/privacy.md, "A read key reads only what its account reads, on two GET routes, and nothing else"
import { scheduler } from "node:timers/promises";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Effect, Layer, ManagedRuntime } from "effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { describe, expect, it } from "vitest";
import { SecurityReadKey } from "../src/screens/account/SecurityReadKey.tsx";
import type { PageRuntime } from "../src/app/runtime.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const API = "/api/v1/security-read-key";
const GITHUB_ID = "900000098";
const SECRET_A = `slop_sr_${"A".repeat(43)}`;
const SECRET_B = `slop_sr_${"B".repeat(43)}`;
const EXISTING = { key: { createdAt: "2026-11-20T10:00:00.000Z", lastUsedAt: "2026-12-07T08:30:00.000Z" } };
const EXISTING_NEVER_USED = { key: { createdAt: "2026-11-20T10:00:00.000Z", lastUsedAt: null } };
const NO_KEY = { key: null };

type Seen = { method: string; url: string; headers: string };

type Mode = "existing" | "neverUsed" | "noKey" | "get500" | "badStatus" | "failOnce" | "create500" | "badSecret" | "revoke500";

function json(request: unknown, body: unknown, status = 200) {
  return HttpClientResponse.fromWeb(
    request as Parameters<typeof HttpClientResponse.fromWeb>[0],
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
}

function stubRuntime(mode: Mode, seen: Seen[]) {
  let gets = 0;
  const httpLayer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.makeWith<HttpClientError.HttpClientError, never, HttpClientError.HttpClientError, never>(
      (requestEffect) =>
        Effect.map(requestEffect, (request) => {
          seen.push({ method: String(request.method), url: String(request.url), headers: JSON.stringify(request.headers) });
          if (String(request.url) === API && String(request.method) === "GET") {
            gets += 1;
            if (mode === "get500") return json(request, {}, 500);
            if (mode === "badStatus") return json(request, { key: { createdAt: 7 } });
            if (mode === "failOnce" && gets === 1) return json(request, {}, 500);
            if (mode === "neverUsed") return json(request, EXISTING_NEVER_USED);
            if (mode === "noKey" || mode === "create500" || mode === "badSecret" || mode === "revoke500") return json(request, NO_KEY);
            return json(request, EXISTING);
          }
          if (String(request.url) === API && String(request.method) === "POST") {
            if (mode === "create500") return json(request, {}, 500);
            if (mode === "badSecret") return json(request, { secret: "not-a-key" });
            const secret = seen.filter((s) => s.method === "POST").length > 1 ? SECRET_B : SECRET_A;
            return json(request, { secret });
          }
          if (String(request.url) === API && String(request.method) === "DELETE") {
            if (mode === "revoke500") return json(request, {}, 500);
            return json(request, NO_KEY);
          }
          return json(request, {}, 404);
        }),
      (request) => Effect.succeed(request),
    ),
  );
  return ManagedRuntime.make(httpLayer) as unknown as PageRuntime;
}

type Harness = {
  root: Root;
  container: HTMLDivElement;
  seen: Seen[];
  runtime: PageRuntime;
  unmount: () => void;
};

function harness(mode: Mode): Harness {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const seen: Seen[] = [];
  const runtime = stubRuntime(mode, seen);
  const h: Harness = {
    root,
    container,
    seen,
    runtime,
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
      void (runtime as unknown as { dispose: () => Promise<void> }).dispose?.();
    },
  };
  act(() => {
    root.render(<SecurityReadKey runtime={runtime} githubId={GITHUB_ID} />);
  });
  return h;
}

function buttonByText(h: Harness, text: string): HTMLButtonElement {
  const el = [...h.container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (el === undefined) throw new Error(`button "${text}" missing (have: ${[...h.container.querySelectorAll("button")].map((b) => b.textContent?.trim()).join(" | ")})`);
  return el;
}

function buttonMaybe(h: Harness, text: string): HTMLButtonElement | null {
  return [...h.container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) ?? null;
}

function click(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

async function flush(ms = 150) {
  await act(async () => {
    await scheduler.wait(ms);
  });
}

function secretShown(h: Harness): string | null {
  return h.container.querySelector("code")?.textContent ?? null;
}

function statusText(h: Harness): string | null {
  return h.container.querySelector("p[role='status']")?.textContent ?? null;
}

function alertText(h: Harness): string | null {
  return h.container.querySelector("[role='alert']")?.textContent ?? null;
}

describe("security read key status", () => {
  it("an existing key is read on mount and shown with Rotate, not Create", async () => {
    const h = harness("existing");
    try {
      await flush();
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`]);
      expect(h.seen[0]?.headers).toContain(GITHUB_ID);
      expect(h.container.textContent).toContain("Key created Nov 20, 2026 · Last used Dec 7, 2026");
      expect(buttonByText(h, "Rotate read key")).toBeTruthy();
      expect(buttonMaybe(h, "Create read key")).toBeNull();
      expect(secretShown(h)).toBeNull();
    } finally {
      h.unmount();
    }
  });

  it("a key that was never used shows Last used never", async () => {
    const h = harness("neverUsed");
    try {
      await flush();
      expect(h.container.textContent).toContain("Key created Nov 20, 2026 · Last used never");
      expect(buttonByText(h, "Rotate read key")).toBeTruthy();
    } finally {
      h.unmount();
    }
  });

  it("no key shows Create read key and no status line", async () => {
    const h = harness("noKey");
    try {
      await flush();
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`]);
      expect(buttonByText(h, "Create read key")).toBeTruthy();
      expect(buttonMaybe(h, "Rotate read key")).toBeNull();
      expect(h.container.textContent).not.toContain("Key created");
      expect(secretShown(h)).toBeNull();
    } finally {
      h.unmount();
    }
  });

  it("a failed status read shows the failure with Retry and hides the actions until it loads", async () => {
    const h = harness("failOnce");
    try {
      await flush();
      expect(alertText(h)).toContain("Your key status could not be loaded. Retry.");
      expect(buttonMaybe(h, "Create read key")).toBeNull();
      expect(buttonMaybe(h, "Rotate read key")).toBeNull();
      expect(buttonMaybe(h, "Revoke key")).toBeNull();
      click(buttonByText(h, "Retry"));
      await flush();
      expect(h.seen.filter((s) => s.method === "GET")).toHaveLength(2);
      expect(h.container.textContent).toContain("Key created Nov 20, 2026 · Last used Dec 7, 2026");
      expect(buttonByText(h, "Rotate read key")).toBeTruthy();
    } finally {
      h.unmount();
    }
  });

  it("an invalid status from the server reports the failure", async () => {
    const h = harness("badStatus");
    try {
      await flush();
      expect(alertText(h)).toContain("The server returned an invalid security read key status.");
      expect(buttonMaybe(h, "Create read key")).toBeNull();
    } finally {
      h.unmount();
    }
  });
});

describe("security read key create, rotate and revoke", () => {
  it("creating with no key posts once, shows the secret once, and turns the button into Rotate", async () => {
    const h = harness("noKey");
    try {
      await flush();
      click(buttonByText(h, "Create read key"));
      await flush();
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`, `POST ${API}`]);
      expect(h.seen[1]?.headers).toContain(GITHUB_ID);
      expect(secretShown(h)).toBe(SECRET_A);
      expect(statusText(h)).toBe("New personal security read key created. Any previous key stopped working immediately.");
      expect(buttonByText(h, "Rotate read key")).toBeTruthy();
      expect(h.container.querySelector('button[aria-label="Copy security read key"]')).not.toBeNull();
    } finally {
      h.unmount();
    }
  });

  it("a second create rotates: the old secret leaves the screen and only the new one is shown", async () => {
    const h = harness("existing");
    try {
      await flush();
      click(buttonByText(h, "Rotate read key"));
      await flush();
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`, `POST ${API}`]);
      expect(secretShown(h)).toBe(SECRET_A);
      expect(h.container.textContent).not.toContain("Key created Nov 20, 2026");
      click(buttonByText(h, "Rotate read key"));
      await flush();
      expect(secretShown(h)).toBe(SECRET_B);
      expect(h.container.textContent).not.toContain(SECRET_A);
    } finally {
      h.unmount();
    }
  });

  it("revoking clears the secret and the stale status, and returns the button to Create read key", async () => {
    const h = harness("existing");
    try {
      await flush();
      click(buttonByText(h, "Rotate read key"));
      await flush();
      expect(secretShown(h)).toBe(SECRET_A);
      click(buttonByText(h, "Revoke key"));
      await flush();
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`, `POST ${API}`, `DELETE ${API}`]);
      expect(secretShown(h)).toBeNull();
      expect(statusText(h)).toBe("Security read key revoked.");
      expect(h.container.textContent).not.toContain("Key created Nov 20, 2026");
      expect(buttonByText(h, "Create read key")).toBeTruthy();
      expect(buttonByText(h, "Revoke key").disabled).toBe(true);
    } finally {
      h.unmount();
    }
  });

  it("a double click on Create issues a single POST", async () => {
    const h = harness("noKey");
    try {
      await flush();
      const create = buttonByText(h, "Create read key");
      click(create);
      click(create);
      await flush();
      expect(h.seen.filter((s) => s.method === "POST")).toHaveLength(1);
      expect(secretShown(h)).toBe(SECRET_A);
    } finally {
      h.unmount();
    }
  });

  it("a failed create reports the failure and shows no secret", async () => {
    const h = harness("create500");
    try {
      await flush();
      click(buttonByText(h, "Create read key"));
      await flush();
      expect(alertText(h)).toBe("Your key could not be created. Retry.");
      expect(secretShown(h)).toBeNull();
      expect(buttonByText(h, "Create read key")).toBeTruthy();
    } finally {
      h.unmount();
    }
  });

  it("an invalid secret from the server reports the failure and shows no secret", async () => {
    const h = harness("badSecret");
    try {
      await flush();
      click(buttonByText(h, "Create read key"));
      await flush();
      expect(alertText(h)).toBe("The server returned an invalid security read key.");
      expect(secretShown(h)).toBeNull();
    } finally {
      h.unmount();
    }
  });

  it("revoke is disabled while no key exists, so no empty revoke is sent", async () => {
    const h = harness("noKey");
    try {
      await flush();
      const revoke = buttonByText(h, "Revoke key");
      expect(revoke.disabled).toBe(true);
      expect(h.seen.map((s) => `${s.method} ${s.url}`)).toEqual([`GET ${API}`]);
      expect(statusText(h)).toBeNull();
    } finally {
      h.unmount();
    }
  });

  it("a failed revoke reports the failure and keeps the secret on screen", async () => {
    const h = harness("revoke500");
    try {
      await flush();
      click(buttonByText(h, "Create read key"));
      await flush();
      expect(secretShown(h)).toBe(SECRET_A);
      click(buttonByText(h, "Revoke key"));
      await flush();
      expect(alertText(h)).toBe("Your key could not be revoked. Retry.");
      expect(secretShown(h)).toBe(SECRET_A);
    } finally {
      h.unmount();
    }
  });
});
