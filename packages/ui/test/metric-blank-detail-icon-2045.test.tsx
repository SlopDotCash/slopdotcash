// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Metric } from "../src/components/Metric.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("holds no empty space for a blank detail or icon and still shows zero", () => {
  const blank = show(<dl><Metric label="Merges" value="3" icon="   " detail="   " /></dl>);
  expect(blank.querySelectorAll("dd")).toHaveLength(1);
  expect(blank.querySelector("span")).toBeNull();
  const zero = show(<dl><Metric label="Merges" value="3" icon={0} detail={0} /></dl>);
  expect([...zero.querySelectorAll("dd")].map((dd) => dd.textContent)).toEqual(["03", "0"]);
});
