// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { PageHeader } from "../src/index.ts";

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


it("a PageHeader eyebrow and lead of zero are shown, not dropped", () => {
  const host = show(<PageHeader title="Cycle" eyebrow={0} lead={0} />);
  expect(host.querySelector("h1")?.textContent).toBe("Cycle");
  expect([...host.querySelectorAll("div, p")].map((node) => node.textContent)).toContain("0");
  expect(host.querySelectorAll("p")).toHaveLength(1);
  expect(host.querySelector("p")?.textContent).toBe("0");
  const bare = show(<PageHeader title="Cycle" eyebrow="" lead={undefined} />);
  expect(bare.querySelectorAll("p")).toHaveLength(0);
});
