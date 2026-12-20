// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(current: number) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(<Stepper steps={["One", "Two", "Three"]} current={current} />); });
  return [...host.querySelectorAll("li")];
}

it("marks the step in progress for a fractional position and none for NaN", () => {
  const fractional = show(1.5);
  expect(fractional[1]?.getAttribute("aria-current")).toBe("step");
  expect(fractional.filter((item) => item.getAttribute("aria-current") === "step")).toHaveLength(1);
  expect(show(Number.NaN).some((item) => item.getAttribute("aria-current") === "step")).toBe(false);
  expect(show(0)[0]?.getAttribute("aria-current")).toBe("step");
});
