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

it("marks the step in progress for a fractional position", () => {
  const host = show(<Stepper steps={[" Plan ", "", "Plan"]} current={1.9} doneLabel=" " />);
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["Plan", "2Step 2", "3Plan"]);
  expect(items[0]?.querySelector('[aria-label="Done"]')).not.toBeNull();
  expect(items[1]?.getAttribute("aria-current")).toBe("step");
  expect(items[2]?.getAttribute("aria-current")).toBeNull();
  const finished = show(<Stepper steps={["Plan", "Ship"]} current={9} />);
  expect([...finished.querySelectorAll("li")].every((item) => item.getAttribute("aria-current") === null)).toBe(true);
  expect(finished.querySelectorAll('[aria-label="Done"]')).toHaveLength(2);
});
