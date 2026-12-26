// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Disclosure } from "../src/components/Disclosure.tsx";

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

it("names a disclosure whose summary is blank and keeps a summary of zero", () => {
  const blank = show(<Disclosure summary="   ">October</Disclosure>);
  expect(blank.querySelector("button")?.textContent).toContain("Details");
  const zero = show(<Disclosure summary="0">October</Disclosure>);
  expect(zero.querySelector("button")?.textContent).toContain("0");
  expect(zero.querySelector("button")?.textContent).not.toContain("Details");
});
