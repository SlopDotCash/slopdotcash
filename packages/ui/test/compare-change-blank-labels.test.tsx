// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { CompareChange } from "../src/index.ts";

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

it("blank CompareChange labels still say which value is current and which is proposed", () => {
  const host = show(<CompareChange changes={[{ label: "Fee", current: "1", proposed: "2" }]} currentLabel="   " proposedLabel="" />);
  expect([...host.querySelectorAll(".sr-only")].map((node) => node.textContent)).toEqual(["Current: ", "Proposed: "]);

  const named = show(<CompareChange changes={[{ label: "Fee", current: "1", proposed: "2" }]} currentLabel="Now" proposedLabel="Next" />);
  expect([...named.querySelectorAll(".sr-only")].map((node) => node.textContent)).toEqual(["Now: ", "Next: "]);
});
