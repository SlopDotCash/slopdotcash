// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Metric } from "../src/components/Metric.tsx";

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

it("says what a metric with a blank label counts", () => {
  const host = show(
    <dl>
      <Metric label=" " value=" " detail=" " />
    </dl>,
  );
  expect(host.querySelector("dt")?.textContent).toBe("Value");
  expect(host.querySelectorAll("dd")).toHaveLength(1);
  expect(host.querySelector("dd")?.textContent).toBe("—");
  const padded = show(
    <dl>
      <Metric label=" Merged " value=" 12 " detail=" This week " />
    </dl>,
  );
  expect(padded.querySelector("dt")?.textContent).toBe("Merged");
  expect([...padded.querySelectorAll("dd")].map((node) => node.textContent)).toEqual(["12", "This week"]);
});
