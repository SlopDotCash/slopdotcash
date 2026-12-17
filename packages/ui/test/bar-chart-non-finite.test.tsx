// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { BarChart } from "../src/components/BarChart.tsx";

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

it("a non-finite bar does not blank the finite bars beside it", () => {
  const host = show(
    <BarChart
      label="Activity"
      bars={[
        { label: "Mon: 2", value: 2 },
        { label: "Tue: unknown", value: Number.NaN },
        { label: "Wed: 4", value: 4 },
        { label: "Thu: unknown", value: Number.POSITIVE_INFINITY },
      ]}
    />,
  );
  const heights = [...host.querySelectorAll("figure > div")].map((bar) => (bar as HTMLElement).style.height);
  expect(heights).toEqual(["50%", "0%", "100%", "0%"]);
});
