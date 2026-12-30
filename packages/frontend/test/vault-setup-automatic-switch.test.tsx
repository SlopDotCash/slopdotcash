// @vitest-environment happy-dom
// spec/ui/controls.md, "A disabled or busy control refuses activation and stays named"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { VaultSetup } from "../src/screens/funding/vault/VaultSetup.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("vault setup automatic payment switch", () => {
  it("names the recovery switch as well as the create switch", () => {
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
          address="0x5e1f0000000000000000000000000000000000b0"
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
    const trouble = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Having trouble?"));
    act(() => trouble?.click());
    const switches = [...host.querySelectorAll('[role="switch"]')];
    const labels = [...host.querySelectorAll("label")].filter((label) => label.textContent === "Automatic monthly payment");
    expect(switches).toHaveLength(2);
    expect(labels).toHaveLength(2);
    expect(new Set(switches.map((control) => control.id)).size).toBe(2);
    expect(labels.map((label) => label.htmlFor).sort()).toEqual(switches.map((control) => control.id).sort());
    act(() => root.unmount());
    host.remove();
  });
});
