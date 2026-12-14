// @vitest-environment happy-dom
// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { pageRuntime } from "../src/app/runtime.vibe";
import { EnforcementPanel } from "../src/screens/admin/EnforcementPanel.tsx";
import { projects } from "../src/screens/admin/fixtures.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("starts the enforcement form again when the project's enforcement record moves on", async () => {
  const project = projects[0];
  if (project === undefined) throw new Error("admin fixture project missing");
  const runtime = pageRuntime({ kind: "Project", projectId: project.id, cycleId: "", login: "", owner: "", repo: "", number: "", caseId: "", prizeId: "" });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const panel = (enforcement: typeof project.enforcement) => (
    <EnforcementPanel runtime={runtime} project={{ ...project, enforcement }} actorId="7" onAccessLost={() => undefined} onDone={() => undefined} />
  );
  try {
    await act(() => Promise.resolve(root.render(panel(project.enforcement))));
    const select = host.querySelector("select");
    const reason = host.querySelector("textarea");
    expect(select?.value).toBe("quarantine");
    if (reason === null) throw new Error("reason field missing");
    await act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(reason, "stale reason");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.querySelector("textarea")?.value).toBe("stale reason");

    await act(() =>
      Promise.resolve(
        root.render(
          panel({
            ...project.enforcement,
            state: "banned",
            appeal: "requested",
            nextSequence: project.enforcement.nextSequence + 1,
            bannedMaintainers: [{ githubId: "777", githubLogin: "forge-owner" }],
          }),
        ),
      ),
    );
    expect(host.querySelector("select")?.value).toBe("reinstate_accounts");
    expect(host.querySelector("textarea")?.value).toBe("");
  } finally {
    await act(() => Promise.resolve(root.unmount()));
    host.remove();
    await runtime.dispose();
  }
});
