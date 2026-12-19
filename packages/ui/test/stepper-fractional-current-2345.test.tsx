// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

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

it("marks the reached step and keeps same-name steps apart", () => {
  const host = show(<Stepper steps={["Review", "Review", "  "]} current={1.9} doneLabel=" " />);
  const items = [...host.querySelectorAll("li")];
  expect(items).toHaveLength(3);
  expect(items[1]?.getAttribute("aria-current")).toBe("step");
  expect(items[0]?.querySelector("svg")?.getAttribute("aria-label")).toBe("Done");
  expect(items[2]?.textContent).toContain("Step 3");
  const unplaced = show(<Stepper steps={["Review", "Pay"]} current={Number.NaN} />);
  expect(unplaced.querySelector('[aria-current="step"]')).toBeNull();
});
