// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Address } from "../src/components/Address.tsx";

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

it("offers no copy action for a blank address and still names it", () => {
  const blank = show(<Address value="   " label="   " copyLabel="   " />);
  expect(blank.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Address");
  expect(blank.querySelector('[role="group"]')?.getAttribute("tabindex")).toBeNull();
  expect(blank.textContent).toContain("No address");
  expect(blank.querySelector("button")).toBeNull();
  const real = show(<Address value="0xabc" label="   " copyLabel="   " />);
  expect(real.textContent).toContain("0xabc");
  expect(real.querySelector("button")?.getAttribute("aria-label")).toBe("Copy address");
});
