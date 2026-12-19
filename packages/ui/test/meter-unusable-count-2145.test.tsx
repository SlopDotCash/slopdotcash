// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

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

it("keeps same-labelled segments and reads an unusable count as zero", () => {
  const host = show(
    <Meter
      label="Outcomes"
      segments={[
        { label: "Other", value: 2, tone: "Positive" },
        { label: "Other", value: 3, tone: "Caution" },
        { label: "Broken", value: Number.NaN, tone: "Negative" },
        { label: "Huge", value: Number.POSITIVE_INFINITY, tone: "Notice" },
        { label: "Below", value: -2, tone: "Neutral" },
      ]}
    />,
  );
  const rows = [...host.querySelectorAll("li")].map((row) => row.textContent);
  expect(rows).toEqual(["Other2", "Other3", "Broken0", "Huge0", "Below0"]);
  expect(host.querySelector("figure > div")?.children).toHaveLength(2);
});
