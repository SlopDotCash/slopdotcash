// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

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

it("falls back to the token and leaves blank parts out", () => {
  const host = show(
    <TokenAmount value=" " symbol=" " token=" 0xabc " gross=" " fee=" 1 " label=" " partLabels={ gross: " ", fee: " " } />,
  );
  expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Exact amount");
  expect(host.textContent).toContain("—");
  expect(host.textContent).toContain("0xabc");
  expect(host.textContent).toContain("Fee");
  expect(host.textContent).not.toContain("Gross");
  expect(host.querySelectorAll("dt")).toHaveLength(1);
});
