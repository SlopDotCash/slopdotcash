// @vitest-environment happy-dom
// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { EnforcementPanel } from "../src/screens/admin/EnforcementPanel.tsx";
import { projects } from "../src/screens/admin/fixtures.ts";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const decisions: Array<(response: Response) => void> = [];
vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  if (pathname === "/api/v1/project-session") return Promise.resolve(Response.json({ session: { githubId: "7", githubLogin: "moderator", admin: true } }));
  if (pathname.endsWith("/enforcement-preview")) {
    return Promise.resolve(
      Response.json({
        preview: {
          projectId: "engine",
          projectName: "Engine",
          action: "quarantine",
          sequence: 1,
          stateBefore: "clear",
          stateAfter: "quarantined",
          appealBefore: "none",
          appealAfter: "none",
          result: "revision_appended",
          pendingReason: null,
          maintainerBans: [],
          accountReinstatements: [],
          revision: { before: 3, after: 4, statusBefore: "active", statusAfter: "active", listingTierBefore: "community", listingTierAfter: "community" },
        },
      }),
    );
  }
  if (pathname.endsWith("/enforcement")) return new Promise<Response>((answer) => decisions.push(answer));
  return Promise.resolve(Response.json({ error: "not_found", message: "Not found." }, { status: 404 }));
});

function fill(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

it("shows a failed enforcement confirmation even when the project record moved meanwhile", async () => {
  const runtime = pageRuntime({ kind: "Administration", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const project = projects[0];
  if (project === undefined) throw new Error("fixture project missing");
  const render = (revision: number) => {
    act(() => {
      root.render(<EnforcementPanel runtime={runtime} project={{ ...project, revision }} actorId="7" onAccessLost={() => {}} onDone={() => {}} />);
    });
  };
  const button = (name: string) => [...host.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === name);
  render(3);
  const reason = host.querySelector("textarea");
  const evidence = [...host.querySelectorAll("input")].find((entry) => entry.placeholder === "URL or case ID");
  if (reason === null || evidence === undefined) throw new Error("enforcement fields missing");
  act(() => {
    fill(reason, "Credential stealer in the install script.");
    fill(evidence, "https://github.com/octo-org/engine/security/advisories/GHSA-0000");
  });
  await act(() => Promise.resolve(button("Preview")?.click()));
  await vi.waitFor(() => expect(button("Confirm: Quarantine")).toBeTruthy());
  await act(() => Promise.resolve(button("Confirm: Quarantine")?.click()));
  await vi.waitFor(() => expect(decisions).toHaveLength(1));
  render(4);
  await act(() => Promise.resolve(decisions[0]?.(Response.json({ error: "sequence_conflict", message: "The enforcement sequence moved. Preview again." }, { status: 409 }))));
  await vi.waitFor(() => expect(host.textContent).toContain("The enforcement sequence moved. Preview again."));
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
