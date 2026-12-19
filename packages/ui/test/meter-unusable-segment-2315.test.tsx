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

it("keeps same-label parts apart and reads unusable counts as zero", () => {
  const host = show(
    <Meter
      label="Reviews"
      segments={[
        { label: "Done", value: Number.NaN, tone: "Positive" },
        { label: "Done", value: 2, tone: "Caution" },
        { label: "Waiting", value: -3, tone: "Negative" },
      ]}
    />,
  );
  const rows = [...host.querySelectorAll("li")];
  expect(rows).toHaveLength(3);
  expect(rows[0]?.textContent).toContain("0");
  expect(rows[2]?.textContent).toContain("0");
  expect(host.textContent).not.toContain("NaN");
});
