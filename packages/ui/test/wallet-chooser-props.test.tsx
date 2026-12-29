// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { WalletChooser } from "../src/components/WalletChooser.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | undefined;
const show = (node: ReactNode) => {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
};
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = undefined; });

it("keeps the caller's root attributes in the connected and empty states, not only while choosing", () => {
  const connected = show(
    <WalletChooser id="payout-wallet" title="Payout wallet" legend="Payout wallet" wallets={[]} onConnect={() => {}} address="0x8f3a" />,
  );
  expect(connected.querySelector("#payout-wallet")?.getAttribute("title")).toBe("Payout wallet");
  act(() => root?.unmount());
  document.body.replaceChildren();
  const empty = show(<WalletChooser id="payout-wallet" title="Payout wallet" legend="Payout wallet" wallets={[]} onConnect={() => {}} />);
  expect(empty.querySelector("#payout-wallet")?.getAttribute("title")).toBe("Payout wallet");
});
