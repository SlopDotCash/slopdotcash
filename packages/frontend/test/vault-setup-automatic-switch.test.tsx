// @vitest-environment happy-dom
// spec/ui/controls.md, "A disabled or busy control refuses activation and stays named"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { VaultSetup } from "../src/screens/funding/vault/VaultSetup.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderSetup(address: string | undefined) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(
      <VaultSetup
        purpose="ordinary"
        read="ready"
        loginHref="/login"
        networks={["base-mainnet"]}
        network="base-mainnet"
        wallets={[{ id: "1", name: "Rabby" }]}
        address={address}
        claimed
        recoverable
        automatic
        capDisplay="1,000 USDC"
        onNetwork={() => {}}
        onConnect={() => {}}
        onChooseAnother={() => {}}
        onConfirm={() => {}}
        onAutomatic={() => {}}
        onReview={() => {}}
        onRecover={() => {}}
        onCreate={() => {}}
        onChangeReview={() => {}}
        onRegisterExisting={() => {}}
        onCheck={() => {}}
        onEnterHash={() => {}}
        onConfirmUnsent={() => {}}
        onClearUnreadable={() => {}}
        onReload={() => {}}
      />,
    );
  });
  return { host, root };
}

function expectNamedSwitch(host: HTMLElement) {
  const switches = [...host.querySelectorAll('[role="switch"]')];
  const labels = [...host.querySelectorAll("label")].filter((label) => label.textContent === "Automatic monthly payment");
  expect(switches).toHaveLength(1);
  expect(labels).toHaveLength(1);
  expect(switches[0]?.id).not.toBe("");
  expect(labels[0]?.htmlFor).toBe(switches[0]?.id);
}

describe("vault setup automatic payment switch", () => {
  it("names the create switch for a confirmed wallet", () => {
    const { host, root } = renderSetup("0x5e1f0000000000000000000000000000000000b0");
    expectNamedSwitch(host);
    act(() => root.unmount());
    host.remove();
  });

  it("names the recovery switch without a connected wallet", () => {
    const { host, root } = renderSetup(undefined);
    const trouble = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Having trouble?"));
    act(() => trouble?.click());
    expectNamedSwitch(host);
    act(() => root.unmount());
    host.remove();
  });
});
