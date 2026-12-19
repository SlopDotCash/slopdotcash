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

it("names a blank step by its place", () => {
  const host = show(<Stepper steps={[" ", " ", " Ship "]} current={1} doneLabel=" " />);
  const items = [...host.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["Step 1", "2Step 2", "3Ship"]);
  expect(items[1]?.getAttribute("aria-current")).toBe("step");
  expect(host.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Done");
  const none = show(<Stepper steps={["Build", "Ship"]} current={Number.NaN} />);
  expect(none.querySelector('[aria-current="step"]')).toBeNull();
  expect(none.querySelector('[role="img"]')).toBeNull();
});
