// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { SegmentedControl } from "../src/components/SegmentedControl.tsx";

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

it("chooses a segment whose value is empty", () => {
  const chosen: string[] = [];
  const host = show(
    <SegmentedControl
      aria-label="Period"
      value="week"
      onValueChange={(next) => chosen.push(next)}
      options={[
        { value: "", label: "All" },
        { value: "week", label: "Week" },
      ]}
    />,
  );
  const all = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "All")!;
  act(() => { all.click(); });
  expect(chosen).toEqual([""]);
});
