// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Avatar } from "../src/components/Avatar.tsx";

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

it("shows a named initial for a blank avatar picture and name", () => {
  const blank = show(<Avatar name="   " src="   " decorative={false} />);
  expect(blank.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Account");
  expect(blank.querySelector("img")).toBeNull();
  expect(blank.textContent).toContain("A");
  const named = show(<Avatar name="senku" decorative={false} />);
  expect(named.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("senku");
  expect(named.textContent).toContain("S");
});
