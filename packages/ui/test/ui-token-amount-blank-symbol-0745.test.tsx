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

it("falls back to the token address when the symbol is blank", () => {
  expect(show(<TokenAmount value="1.5" symbol=" " token="0xabc" />).textContent).toContain("1.5 0xabc");
  expect(show(<TokenAmount value="1.5" symbol=" USDC " token="0xabc" />).textContent).toContain("1.5 USDC");
});

it("reads with token after it when neither symbol nor address is recorded", () => {
  expect(show(<TokenAmount value="1.5" />).textContent).toContain("1.5 token");
  expect(show(<TokenAmount value="1.5" symbol="" token=" " />).textContent).toContain("1.5 token");
});
