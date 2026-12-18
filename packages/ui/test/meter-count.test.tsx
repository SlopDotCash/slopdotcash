// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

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

it("a segment with no usable count is zero in the bar and the legend, and repeated labels both show", () => {
  const host = show(
    <Meter
      label="Work"
      segments={[
        { label: "Open", value: Number.POSITIVE_INFINITY, tone: "Positive" },
        { label: "Open", value: Number.NaN, tone: "Caution" },
        { label: "Open", value: -2, tone: "Negative" },
        { label: "Open", value: 3, tone: "Neutral" },
      ]}
    />,
  );
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["Open0", "Open0", "Open0", "Open3"]);
  const bar = host.querySelector("figure > div")!;
  expect(bar.children).toHaveLength(1);
  expect((bar.children[0] as HTMLElement).style.flexGrow).toBe("3");
});
