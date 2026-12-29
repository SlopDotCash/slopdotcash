// @vitest-environment happy-dom
// spec/frontend/composition.md, "Account changes erase drafts and preserve every child invariant"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { RecruitingCard } from "../src/screens/profiles/ProfilePage.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  if (pathname === "/api/v1/project-session") return Promise.resolve(Response.json({ session: { githubId: "7", githubLogin: "viewer", admin: false } }));
  if (pathname === "/api/v1/recruiting/profiles/octocat") return Promise.resolve(Response.json({ login: "octocat", optedIn: true, languages: [], projects: [], note: "" }));
  return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
});

function fill(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

it("erases a recruiting introduction draft when the account changes", async () => {
  const runtime = pageRuntime({ kind: "Points", projectId: "", cycleId: "", login: "octocat", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (viewerId: string) => {
    act(() => {
      root.render(<RecruitingCard runtime={runtime} login="octocat" signedIn isOwn={false} viewerId={viewerId} />);
    });
  };
  render("7");
  await vi.waitFor(() => expect(host.textContent).toContain("Request introduction via Slop Inbox"));
  const summary = [...host.querySelectorAll("summary, button")].find((entry) => entry.textContent?.includes("Request introduction"));
  act(() => {
    (summary as HTMLElement | undefined)?.click();
  });
  const company = host.querySelector<HTMLInputElement>('input[placeholder="Acme"]');
  if (company === null) throw new Error("company field missing");
  act(() => {
    fill(company, "Acme Private");
  });
  expect(company.value).toBe("Acme Private");
  const message = host.querySelector<HTMLTextAreaElement>("textarea");
  if (message === null) throw new Error("message field missing");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(message, "Hello from Acme");
    message.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const send = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Send via Slop Inbox"));
  act(() => {
    (send as HTMLElement | undefined)?.click();
  });
  await vi.waitFor(() => expect(host.textContent).toContain("Introduction request could not be sent. Try again."));
  render("8");
  const next = host.querySelector<HTMLInputElement>('input[placeholder="Acme"]');
  expect(next?.value).toBe("");
  expect(host.textContent).not.toContain("Introduction request could not be sent. Try again.");
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
