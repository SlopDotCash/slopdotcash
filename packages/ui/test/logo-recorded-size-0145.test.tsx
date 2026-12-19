// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Logo } from "../src/components/Logo.tsx";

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

it("shows the mark for a recorded size and variant", () => {
  const recorded = show(<Logo size={" LG " as never} variant={" INVERSE " as never} label=" " />);
  const mark = recorded.querySelector("svg");
  expect(mark?.getAttribute("aria-label")).toBe("Slop");
  expect(mark?.getAttribute("class")).toContain("size-10");
  expect(recorded.querySelector("rect")?.getAttribute("fill")).toBe("#0f0e0c");
  const unknown = show(<Logo size={"huge" as never} variant={"neon" as never} wordmark label=" slop.cash " />);
  expect(unknown.querySelector("svg")?.getAttribute("class")).toContain("size-8");
  expect(unknown.querySelector("rect")?.getAttribute("fill")).toBe("#ff5a19");
  expect(unknown.textContent).toBe("slop.cash");
});
