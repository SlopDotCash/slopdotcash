// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { SegmentedControl } from "../src/index.ts";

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

it("blank SegmentedControl labels still name the group and its segments", () => {
  const host = show(
    <SegmentedControl
      aria-label="   "
      value="week"
      onValueChange={() => {}}
      options={[{ value: "week", label: " " }, { value: " ", label: "" }]}
    />,
  );
  expect(host.querySelector('[aria-label="Options"]')).not.toBeNull();
  expect([...host.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["week", "Option"]);
});
