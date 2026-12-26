// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { Logo } from "../src/components/Logo.tsx";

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

it("falls back instead of crashing on a size or variant this build does not name", () => {
  expect(show(<Logo wordmark size={"huge" as never} variant={"neon" as never} />).textContent).toBe("Slop");
  expect(show(<Logo wordmark size={"toString" as never} variant={"toString" as never} />).textContent).toBe("Slop");
});
it("a named size and variant still render", () => {
  expect(show(<Logo wordmark size="lg" variant="inverse" />).textContent).toBe("Slop");
});
