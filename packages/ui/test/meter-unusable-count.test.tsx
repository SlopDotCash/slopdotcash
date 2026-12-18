// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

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

it("reads a non-finite or negative segment count as zero in the legend and leaves it out of the bar", () => {
  const host = show(
    <Meter
      label="Progress"
      segments={[
        { label: "Done", value: 2, tone: "Positive" },
        { label: "Unknown", value: Number.NaN, tone: "Caution" },
        { label: "Negative", value: -3, tone: "Negative" },
        { label: "Endless", value: Number.POSITIVE_INFINITY, tone: "Notice" },
      ]}
    />,
  );
  const legend = [...host.querySelectorAll("li")].map((item) => item.textContent);
  expect(legend).toEqual(["Done2", "Unknown0", "Negative0", "Endless0"]);
  expect(host.querySelector("figure > div")?.children).toHaveLength(1);
});
