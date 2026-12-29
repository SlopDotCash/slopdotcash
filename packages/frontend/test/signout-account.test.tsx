// @vitest-environment happy-dom
// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PageAccount } from "../src/app/mounted.tsx";
import { pageRuntime } from "../src/app/runtime.vibe";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let current = { githubId: "7", githubLogin: "first", admin: false };
vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const { pathname } = new URL(request.url);
  if (pathname === "/api/v1/project-session") return Promise.resolve(Response.json({ session: current }));
  if (pathname === "/api/v1/points/signout") return Promise.resolve(Response.json({ error: "unavailable", message: "Unavailable." }, { status: 500 }));
  return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
});

it("does not carry a failed sign-out alert to the next account", async () => {
  const runtime = pageRuntime({ kind: "Points", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<PageAccount runtime={runtime} />);
  });
  await vi.waitFor(() => expect(host.textContent).toContain("first"));
  const trigger = host.querySelector("button");
  act(() => {
    trigger?.click();
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Sign out"));
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((entry) => entry.textContent?.includes("Sign out"));
  act(() => {
    (item as HTMLElement | undefined)?.click();
  });
  await vi.waitFor(() => expect(host.textContent).toContain("Could not sign out. Retry."));
  current = { githubId: "8", githubLogin: "second", admin: false };
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await vi.waitFor(() => expect(host.textContent).toContain("second"));
  expect(host.textContent).not.toContain("Could not sign out. Retry.");
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
