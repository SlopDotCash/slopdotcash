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

it("keeps same-id checks apart and shows no blank found value", () => {
  const host = show(
    <Checklist
      items={[
        { id: "authority", label: "Authority", status: "SetupReady", value: "   " },
        { id: "authority", label: "Funding", status: "SetupMissing", value: "vault" },
      ]}
    />,
  );
  expect(host.querySelectorAll("li")).toHaveLength(2);
  expect(host.textContent).toContain("Authority");
  expect(host.textContent).toContain("Funding");
  expect(host.querySelectorAll(".flex-1")).toHaveLength(1);
});
