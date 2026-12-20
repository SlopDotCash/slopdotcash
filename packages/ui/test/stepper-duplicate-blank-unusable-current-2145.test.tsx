// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Stepper } from "../src/components/Stepper.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(node); });
  return host;
}

it("keeps steps sharing a name and marks none for an unusable current", () => {
  const host = show(<Stepper steps={["Pay", "Pay", "   "]} current={Number.NaN} />);
  const rows = [...host.querySelectorAll("li")].map((row) => row.textContent);
  expect(rows).toEqual(["1Pay", "2Pay", "3Step 3"]);
  expect(host.querySelector('[aria-current="step"]')).toBeNull();
  const marked = show(<Stepper steps={["Pay", "Ship"]} current={1} doneLabel="   " />);
  expect(marked.querySelector('[aria-label="Done"]')).not.toBeNull();
  expect(marked.querySelector('[aria-current="step"]')?.textContent).toContain("Ship");
});
