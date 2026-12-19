// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CompareChange } from "../src/components/CompareChange.tsx";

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

it("keeps same-labelled changes apart and names both sides when the names are blank", () => {
  const host = show(
    <CompareChange
      currentLabel=" "
      proposedLabel=""
      changes={[
        { label: "Fee", current: "1", proposed: "2" },
        { label: "Fee", current: "3", proposed: "4" },
      ]}
    />,
  );
  expect(host.querySelectorAll("dl > div")).toHaveLength(2);
  const names = [...host.querySelectorAll(".sr-only")].map((node) => node.textContent);
  expect(names).toEqual(["Current: ", "Proposed: ", "Current: ", "Proposed: "]);
});
