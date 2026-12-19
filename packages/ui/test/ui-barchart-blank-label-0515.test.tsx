// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { BarChart } from "../src/components/BarChart.tsx";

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

it("names a blank chart and leaves unusable bars at the floor", () => {
  const host = show(
    <BarChart
      label=" "
      role="presentation"
      aria-label=""
      bars={[
        { label: " ", value: Number.NaN },
        { label: " Mon ", value: -2 },
        { label: "Mon", value: Number.POSITIVE_INFINITY },
        { label: "Tue", value: 2 },
      ]}
    />,
  );
  const chart = host.querySelector('[role="img"]');
  expect(chart?.getAttribute("aria-label")).toBe("Chart");
  expect(host.querySelector('[role="presentation"]')).toBeNull();
  const bars = [...host.querySelectorAll("figure > div")];
  expect(bars.map((bar) => bar.getAttribute("title"))).toEqual([null, "Mon", "Mon", "Tue"]);
  expect(bars.map((bar) => (bar as HTMLElement).style.height)).toEqual(["0%", "0%", "0%", "100%"]);
});
