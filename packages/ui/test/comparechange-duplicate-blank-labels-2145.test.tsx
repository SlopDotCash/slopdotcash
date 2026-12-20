// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CompareChange } from "../src/components/CompareChange.tsx";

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

it("keeps changes sharing a label and names blank sides and values", () => {
  const host = show(
    <CompareChange
      currentLabel="   "
      proposedLabel="   "
      changes={[
        { label: "Fee", current: "1", proposed: "2" },
        { label: "Fee", current: "3", proposed: "4" },
        { label: "   ", current: "   ", proposed: 0 },
      ]}
    />,
  );
  const rows = [...host.querySelectorAll("dl > div")].map((row) => row.textContent);
  expect(rows).toEqual(["FeeCurrent: 1Proposed: 2", "FeeCurrent: 3Proposed: 4", "ChangeCurrent: NoneProposed: 0"]);
});
