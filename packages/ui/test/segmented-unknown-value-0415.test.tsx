// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { SegmentedControl } from "../src/components/SegmentedControl.tsx";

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

it("shows the first segment chosen when the chosen value matches none", () => {
  const host = show(
    <SegmentedControl aria-label=" " options={[{ value: "month", label: " " }, { value: "year", label: " Year " }]} value="week" onValueChange={() => {}} />,
  );
  expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Choose");
  const items = [...host.querySelectorAll("button")];
  expect(items.map((item) => item.textContent)).toEqual(["month", "Year"]);
  expect(items[0]?.getAttribute("data-state")).toBe("on");
  expect(items[1]?.getAttribute("data-state")).toBe("off");
});
