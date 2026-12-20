// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

function show(symbol: string | undefined, token: string | undefined) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => { root.render(<TokenAmount value="1.5" symbol={symbol} token={token} />); });
  return host;
}

it("shows the token address when the symbol is blank, and the symbol when it is present", () => {
  expect(show("  ", "0xabc").textContent).toContain("0xabc");
  expect(show("", "0xabc").textContent).toContain("0xabc");
  const named = show("USDC", "0xabc");
  expect(named.textContent).toContain("USDC");
  expect(named.textContent).not.toContain("0xabc");
});
