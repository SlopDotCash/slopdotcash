// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CodeBlock } from "../src/components/CodeBlock.tsx";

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

it("holds no empty block for blank code and still shows zero", () => {
  const blank = show(<CodeBlock code="   " label="Report" />);
  expect(blank.querySelector("pre")).toBeNull();
  expect(blank.textContent).toBe("");
  const zero = show(<CodeBlock code="0" label="Count" />);
  expect(zero.querySelector("pre")?.textContent).toBe("0");
  expect(zero.textContent).toContain("Count");
});
