// @vitest-environment happy-dom
// spec/designSystem/index.md, "Each tone is a role that is readable as text"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

it("reads a negative or non-finite segment count as zero", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(
      <Meter
        label="Outcomes"
        segments={[
          { label: "Merged", value: -3, tone: "Positive" },
          { label: "Open", value: Number.POSITIVE_INFINITY, tone: "Caution" },
          { label: "Closed", value: 2, tone: "Neutral" },
        ]}
      />,
    );
  });
  expect(host.textContent).toContain("Merged0");
  expect(host.textContent).toContain("Open0");
  expect(host.textContent).toContain("Closed2");
  expect(host.querySelector("figure > div")?.children.length).toBe(1);
});
