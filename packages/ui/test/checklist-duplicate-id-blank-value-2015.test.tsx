// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Checklist } from "../src/components/Checklist.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("keeps both rows when checks share an id and holds no space for a blank value", () => {
  const host = show(
    <Checklist
      items={[
        { id: "authority", label: "Authority", status: "SetupReady", value: "   " },
        { id: "authority", label: "Slopbot", status: "SetupChecking", value: 0 },
      ]}
    />,
  );
  const rows = host.querySelectorAll("li");
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain("Authority");
  expect(rows[0]?.children).toHaveLength(2);
  expect(rows[1]?.textContent).toContain("Slopbot");
  expect(rows[1]?.textContent).toContain("0");
});
