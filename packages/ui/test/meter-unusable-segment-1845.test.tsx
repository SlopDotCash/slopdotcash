// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Meter } from "../src/components/Meter.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

it("reads an infinite, NaN or negative segment count as zero in the bar and the legend", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const segments = [
    { label: "Done", value: Number.POSITIVE_INFINITY, tone: "Positive" },
    { label: "Left", value: Number.NaN, tone: "Neutral" },
    { label: "Negative", value: -3, tone: "Caution" },
    { label: "Real", value: 2, tone: "Notice" },
  ] as const;
  act(() => { root.render(<Meter label="Progress" segments={segments} />); });
  expect(host.textContent).not.toContain("Infinity");
  expect(host.textContent).not.toContain("NaN");
  expect(host.textContent).not.toContain("-3");
  expect(host.textContent).toContain("Real2");
});
