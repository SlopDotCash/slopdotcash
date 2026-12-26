// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CommandBlock } from "../src/components/CommandBlock.tsx";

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

it("offers no copy action for a blank command", () => {
  const blank = show(<CommandBlock command="   " links="   " />);
  expect(blank.querySelector("button")).toBeNull();
  expect(blank.textContent?.trim()).toBe("");
  const inline = show(<CommandBlock command="  " layout="inline" />);
  expect(inline.querySelector("button")).toBeNull();
  const zero = show(<CommandBlock command="0" links={0} />);
  expect(zero.querySelector("button")).not.toBeNull();
  expect(zero.textContent).toContain("0");
});
