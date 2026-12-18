// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { SegmentedControl } from "../src/components/SegmentedControl.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("a segment whose value is the empty string can be chosen, and choosing the current one again calls nothing", () => {
  const onValueChange = vi.fn();
  const host = show(
    <SegmentedControl
      aria-label="Period"
      value="week"
      onValueChange={onValueChange}
      options={[
        { value: "", label: "All" },
        { value: "week", label: "Week" },
      ]}
    />,
  );
  const [all, week] = [...host.querySelectorAll("button")];
  act(() => week?.click());
  expect(onValueChange).not.toHaveBeenCalled();
  act(() => all?.click());
  expect(onValueChange).toHaveBeenCalledTimes(1);
  expect(onValueChange).toHaveBeenCalledWith("");
});
