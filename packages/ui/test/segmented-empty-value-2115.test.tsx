// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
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

it("chooses the empty-valued segment and shows it chosen", () => {
  const onValueChange = vi.fn();
  const options = [
    { value: "", label: "All" },
    { value: "month", label: "Month" },
  ];
  const host = show(<SegmentedControl aria-label="Period" options={options} value="month" onValueChange={onValueChange} />);
  const all = [...host.querySelectorAll("button")].find((button) => button.textContent === "All")!;
  act(() => {
    all.click();
  });
  expect(onValueChange).toHaveBeenCalledWith("");
  const chosen = show(<SegmentedControl aria-label="Period" options={options} value="" onValueChange={onValueChange} />);
  const chosenAll = [...chosen.querySelectorAll("button")].find((button) => button.textContent === "All")!;
  expect(chosenAll.getAttribute("data-state")).toBe("on");
});
