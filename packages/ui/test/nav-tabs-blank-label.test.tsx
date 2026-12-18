// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { NavTabs, NavTab } from "../src/index.ts";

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


it("a blank NavTabs label still names the navigation landmark", () => {
  const host = show(<NavTabs label="  "><NavTab href="/a">A</NavTab></NavTabs>);
  expect(host.querySelector("nav")?.getAttribute("aria-label")).toBe("Navigation");
  const named = show(<NavTabs label="Project"><NavTab href="/a">A</NavTab></NavTabs>);
  expect(named.querySelector("nav")?.getAttribute("aria-label")).toBe("Project");
});
