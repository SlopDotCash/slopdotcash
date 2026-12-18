// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;
function show(node: ReactNode) {
  act(() => { root?.unmount(); });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previous; });

it("a fractional Stepper current marks that step, and blank names still read", () => {
  const host = show(<Stepper steps={["Setup", "Setup", ""]} current={1.5} doneLabel="   " />);
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null]);
  expect(host.querySelector('[aria-label="Done"]')).not.toBeNull();
  expect(items[2]?.textContent).toContain("Step 3");

  const unmarked = show(<Stepper steps={["Setup", "Pay"]} current={Number.NaN} />);
  expect(unmarked.querySelector('[aria-current="step"]')).toBeNull();
});
