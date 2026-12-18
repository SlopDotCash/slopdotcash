// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;

function show(node: ReactNode) {
  act(() => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => {
    root?.render(node);
  });
  return host;
}

beforeAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = undefined;
  document.body.replaceChildren();
});

afterAll(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = previous;
});

it("falls back to the token when the symbol is blank and leaves blank parts out", () => {
  const host = show(<TokenAmount value="1.5" symbol="  " token="0xabc" gross="  " fee="0.01" label="  " />);
  expect(host.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe("Exact amount");
  expect(host.textContent).toContain("1.5 0xabc");
  expect(host.textContent).toContain("Fee0.01");
  expect(host.textContent).not.toContain("Gross");
});

it("keeps a real symbol ahead of the token", () => {
  const host = show(<TokenAmount value="1.5" symbol="USDC" token="0xabc" />);
  expect(host.textContent).toContain("1.5 USDC");
  expect(host.textContent).not.toContain("0xabc");
});
