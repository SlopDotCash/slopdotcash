// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { AccountMenu } from "../src/index.ts";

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


it("a blank AccountMenu login still names the account on its trigger", () => {
  const host = show(<AccountMenu login="  " points=" " onSignOut={() => {}} />);
  expect(host.querySelector(".sr-only")?.textContent).toBe("Account");
  expect(host.textContent).not.toContain("  ");
  const named = show(<AccountMenu login="manuelinee" points="12" onSignOut={() => {}} />);
  expect(named.querySelector(".sr-only")?.textContent).toBe("manuelinee");
  expect(named.textContent).toContain("12");
});
