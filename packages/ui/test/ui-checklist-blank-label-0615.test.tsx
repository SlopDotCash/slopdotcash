// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Checklist } from "../src/components/Checklist.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("names a check whose label is blank by its place", () => {
  const host = show(
    <Checklist
      items={[
        { id: "authority", label: " ", status: "SetupReady" },
        { id: "funding", label: " Funding ", status: "SetupMissing" },
      ]}
    />,
  );
  const rows = [...host.querySelectorAll("li")];
  expect(rows[0]?.textContent).toContain("Check 1");
  expect(rows[1]?.textContent).toContain("Funding");
  expect(rows[1]?.textContent).not.toContain(" Funding ");
});
