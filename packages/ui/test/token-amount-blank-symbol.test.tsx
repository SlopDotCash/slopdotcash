// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("a blank symbol gives way to the token address, and a blank gross or fee shows no part", () => {
  const host = show(<TokenAmount value="10" symbol="  " token="0xabc" gross="" fee=" " />);
  expect(host.textContent).toContain("0xabc");
  expect(host.textContent).not.toContain("Gross");
  expect(host.textContent).not.toContain("Fee");
  const named = show(<TokenAmount value="10" symbol="USDC" token="0xabc" gross="11" fee="1" />);
  expect(named.textContent).toContain("USDC");
  expect(named.textContent).toContain("Gross");
  expect(named.textContent).toContain("Fee");
});
