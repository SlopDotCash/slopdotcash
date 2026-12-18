// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("a fractional current marks the step it falls in, with only earlier steps done", () => {
  const host = show(<Stepper steps={["Account", "Wallet", "Done"]} current={1.5} />);
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.getAttribute("aria-current"))).toEqual([null, "step", null]);
  expect(items[0]?.querySelector('[aria-label="Done"]')).not.toBeNull();
  expect(items[1]?.querySelector('[aria-label="Done"]')).toBeNull();
});

it("a non-finite current marks no step done or current", () => {
  const host = show(<Stepper steps={["Account", "Wallet"]} current={Number.NaN} />);
  expect(host.querySelector('[aria-current="step"]')).toBeNull();
  expect(host.querySelector('[aria-label="Done"]')).toBeNull();
});
