// spec/ui/controls.md, "An exact value scrolls rather than wraps, and the keyboard reaches it to scroll"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { CodeBlock } from "../src/index.ts";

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

it("a blank CodeBlock label names nothing and shows no empty heading", () => {
  const host = show(<CodeBlock code="pnpm check" label="   " aria-label="Check command" />);
  const block = host.querySelector("pre");
  expect(block?.getAttribute("aria-labelledby")).toBeNull();
  expect(block?.getAttribute("aria-label")).toBe("Check command");
  expect(host.querySelector("span")).toBeNull();

  const named = show(<CodeBlock code="pnpm check" label="Check command" />);
  const id = named.querySelector("pre")?.getAttribute("aria-labelledby");
  expect(id).not.toBeNull();
  expect(named.querySelector(`[id="${id}"]`)?.textContent).toBe("Check command");
});
