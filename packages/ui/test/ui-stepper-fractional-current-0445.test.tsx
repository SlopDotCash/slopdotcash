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

it("marks one step for a fractional place and names blank repeated steps", () => {
  const host = show(<Stepper steps={[" ", "Review", "Review"]} current={2.9} doneLabel=" " />);
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["Step 1", "Review", "3Review"]);
  expect(host.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
  expect(items[2]?.getAttribute("aria-current")).toBe("step");
  expect(host.querySelectorAll('[aria-label="Done"]')).toHaveLength(2);
});
