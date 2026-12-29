// @vitest-environment happy-dom
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { offers, signInHref, wallets } from "../src/screens/account/fixtures.ts";
import { WalletManagement, type WalletManagementProps } from "../src/screens/account/WalletManagement.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function props(panel: WalletManagementProps["panel"], onConnect: WalletManagementProps["onConnect"]): WalletManagementProps {
  return { panel, offers, signInHref, onReload: () => {}, onConnect, onConfirmChange: () => {}, onKeepSaved: () => {} };
}

it("closes the wallet picker when the account changes or signs out", () => {
  const connected: Array<[number, string]> = [];
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const render = (panel: WalletManagementProps["panel"]) => {
    act(() => {
      root.render(<WalletManagement {...props(panel, (offer, family) => connected.push([offer, family]))} />);
    });
  };
  const button = (name: string) => [...document.querySelectorAll("button")].find((entry) => entry.getAttribute("aria-label") === name || entry.textContent?.trim() === name);
  render(wallets.loaded);
  act(() => {
    button("Change EVM wallet")?.click();
  });
  expect(button("Connect Rabby")).toBeTruthy();
  render({ ...wallets.loaded, account: { ...wallets.loaded.account, githubUserId: "999" } });
  expect(button("Connect Rabby")).toBeUndefined();
  render(wallets.loaded);
  expect(button("Connect Rabby")).toBeUndefined();
  expect(connected).toEqual([]);
  act(() => {
    root.unmount();
  });
  host.remove();
});
