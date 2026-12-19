// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { CodeBlock } from "../src/components/CodeBlock.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("wraps prose recorded with padding and case", () => {
  const prose = show(<CodeBlock code="a written report" kind={" PROSE " as never} label=" " />);
  const pre = prose.querySelector("pre");
  expect(pre?.className).toContain("whitespace-pre-wrap");
  expect(pre?.querySelector("code")).toBeNull();
  expect(pre?.getAttribute("aria-labelledby")).toBeNull();
  expect(prose.textContent).toBe("a written report");
  const code = show(<CodeBlock code="run it" kind={"bogus" as never} label=" Output " />);
  expect(code.querySelector("pre code")?.textContent).toBe("run it");
  expect(code.querySelector("pre")?.className).toContain("whitespace-pre");
  expect(code.textContent).toContain("Output");
});
