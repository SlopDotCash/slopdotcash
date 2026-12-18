// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("a fractional current marks that step, repeated names both show, and no usable current marks none", () => {
  let host = show(<Stepper steps={["Review", "Review", "Pay"]} current={1.9} />);
  let items = [...host.querySelectorAll("li")];
  expect(items).toHaveLength(3);
  expect(items.map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null]);
  host = show(<Stepper steps={["Review", "Pay"]} current={Number.NaN} />);
  items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.getAttribute("aria-current"))).toEqual([null, null]);
  expect(host.querySelectorAll('[aria-label="Done"]')).toHaveLength(0);
  host = show(<Stepper steps={["Review", "Pay"]} current={99} />);
  expect(host.querySelectorAll('[aria-label="Done"]')).toHaveLength(2);
});
