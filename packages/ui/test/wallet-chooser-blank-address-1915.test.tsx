// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { WalletChooser } from "../src/components/WalletChooser.tsx";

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

it("offers the wallet choice when the connected address is blank", () => {
  const wallets = [{ id: "metamask", name: "MetaMask" }];
  const blank = show(<WalletChooser legend="Connect" wallets={wallets} onConnect={() => {}} address="  " />);
  expect(blank.textContent).toContain("Connect MetaMask");
  const connected = show(<WalletChooser legend="Connect" wallets={wallets} onConnect={() => {}} address=" 0xabc " />);
  expect(connected.textContent).toContain("0xabc");
  expect(connected.textContent).not.toContain("Connect MetaMask");
});
