// @vitest-environment happy-dom
// spec/designSystem/index.md, "Each tone is a role that is readable as text"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(symbol: string | undefined) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<TokenAmount value="10" symbol={symbol} token="0xabc" />);
  });
  return host.textContent ?? "";
}

it("shows the token address when the symbol is blank, and the symbol when it is not", () => {
  expect(show("  ")).toContain("0xabc");
  expect(show("")).toContain("0xabc");
  expect(show("USDC")).toContain("USDC");
  expect(show("USDC")).not.toContain("0xabc");
});
