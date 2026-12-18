// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("reads a segment count that is not a finite positive number as zero", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(
      <Meter
        label="Outcomes"
        segments={[
          { label: "Merged", value: 3, tone: "Positive" },
          { label: "Open", value: Number.POSITIVE_INFINITY, tone: "Neutral" },
          { label: "Closed", value: -2, tone: "Negative" },
          { label: "Unknown", value: Number.NaN, tone: "Caution" },
        ]}
      />,
    );
  });
  const bar = host.querySelector("figure > div");
  expect(bar?.childElementCount).toBe(1);
  expect([...host.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Merged3", "Open0", "Closed0", "Unknown0"]);
  act(() => {
    root.unmount();
  });
  host.remove();
});
