// @vitest-environment happy-dom
// spec/security/enforcement.md, "An administrator records an audited exemption only for a current authorized steward"
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { AdmissionExemptions } from "../src/screens/admin/AdmissionExemptions.tsx";
import { BrowserSession } from "../src/session/browserSession.vibe";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const saves: Array<(response: Response) => void> = [];
vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
  const { pathname } = new URL(new Request(input, init).url);
  if (pathname === "/api/v1/project-session") return Promise.resolve(Response.json({ session: { githubId: "7", githubLogin: "admin", admin: true } }));
  return new Promise<Response>((answer) => saves.push(answer));
});

function fill(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

it("locks the repository and fields while an exemption save is in flight", async () => {
  const runtime = pageRuntime({ kind: "Admin", projectId: "", cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  await runtime.runPromise(Effect.flatMap(BrowserSession, (session) => session.observe("load")));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (revision: number) => {
    act(() => {
      root.render(
        <AdmissionExemptions
          runtime={runtime}
          actorId="7"
          project={{
            id: "engine",
            name: "Engine",
            status: "active",
            revision,
            repositories: [
              { id: "octo-org/engine", githubId: "4242" },
              { id: "octo-org/docs", githubId: "4343" },
            ],
            clearance: null,
          }}
          exemptions={[]}
          onAccessLost={() => {}}
          onSaved={() => {}}
        />,
      );
    });
  };
  render(3);
  const reason = host.querySelector("textarea");
  const decision = host.querySelector("input:not([type='checkbox'])");
  const confirm = host.querySelector("[role='checkbox']");
  const select = host.querySelector("select");
  if (reason === null || decision === null || confirm === null || select === null) throw new Error("exemption fields missing");
  act(() => {
    fill(reason, "Owner approved this repository.");
    fill(decision as HTMLInputElement, "https://example.com/decision");
    (confirm as HTMLElement).click();
  });
  const submit = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.trim() === "Record exemption");
  await act(() => Promise.resolve(submit?.click()));
  await vi.waitFor(() => expect(saves).toHaveLength(1));
  expect(select.disabled).toBe(true);
  expect(reason.disabled).toBe(true);
  render(4);
  const remountedSelect = host.querySelector("select");
  const remountedReason = host.querySelector("textarea");
  if (remountedSelect === null || remountedReason === null) throw new Error("remounted exemption fields missing");
  expect(remountedSelect.disabled).toBe(true);
  expect(remountedReason.disabled).toBe(true);
  expect(saves).toHaveLength(1);
  await act(() => Promise.resolve(saves[0]?.(Response.json({ error: "refused", message: "Refused." }, { status: 409 }))));
  await vi.waitFor(() => expect(remountedSelect.disabled).toBe(false));
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
  await runtime.dispose();
});
