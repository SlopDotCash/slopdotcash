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

it("keeps same-named steps apart and marks the step a fractional current falls in", () => {
  const host = show(<Stepper steps={["Review", "Review", "Pay"]} current={1.5} />);
  const items = [...host.querySelectorAll("li")];
  expect(items).toHaveLength(3);
  expect(items[0].querySelector('[aria-label="Done"]')).not.toBeNull();
  expect(items[0].getAttribute("aria-current")).toBeNull();
  expect(items[1].getAttribute("aria-current")).toBe("step");
  expect(items[1].textContent).toContain("Review");
  expect(items[2].textContent).toContain("3");
  const waiting = show(<Stepper steps={["Review", "Pay"]} current={Number.NaN} />);
  expect(waiting.querySelector('[aria-current="step"]')).toBeNull();
  expect(waiting.querySelector('[aria-label="Done"]')).toBeNull();
});
