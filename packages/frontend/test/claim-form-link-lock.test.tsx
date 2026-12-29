// @vitest-environment happy-dom
// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { ClaimFormView } from "../src/screens/security/program/ClaimForm.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("locks the claim form while a link is in flight", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (busy: boolean) => {
    act(() => {
      root.render(
        <ClaimFormView
          projects={[{ id: "engine", name: "engine" }]}
          projectId="engine"
          advisory="GHSA-2222-3333-4444"
          busy={busy}
          error={null}
          onProject={() => {}}
          onAdvisory={() => {}}
          onSubmit={() => {}}
        />,
      );
    });
  };
  render(false);
  const project = host.querySelector<HTMLSelectElement>("form select");
  const advisory = host.querySelector<HTMLInputElement>("form input");
  if (project === null || advisory === null) throw new Error("claim fields missing");
  expect(project.disabled).toBe(false);
  expect(advisory.disabled).toBe(false);
  render(true);
  expect(project.disabled).toBe(true);
  expect(advisory.disabled).toBe(true);
  act(() => {
    root.unmount();
  });
  host.remove();
});
