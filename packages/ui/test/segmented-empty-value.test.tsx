// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { SegmentedControl } from "../src/components/SegmentedControl.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("choosing the segment whose value is empty reports that value", () => {
  const onValueChange = vi.fn();
  const host = show(
    <SegmentedControl
      aria-label="Filter"
      value="all"
      onValueChange={onValueChange}
      options={[
        { value: "all", label: "All" },
        { value: "", label: "None" },
      ]}
    />,
  );
  const none = [...host.querySelectorAll("button")].find((button) => button.textContent === "None");
  act(() => {
    none?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(onValueChange).toHaveBeenCalledWith("");
});
