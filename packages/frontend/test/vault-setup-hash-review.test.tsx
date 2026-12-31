// @vitest-environment happy-dom
// spec/frontend/ownerVault.md, "Story: Create and register the vault without asking the wallet twice"; spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { VaultSetup, type VaultSetupProps } from "../src/screens/funding/vault/VaultSetup.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = () => undefined;
const props = (owner: string, capDisplay = "$100"): VaultSetupProps => ({
  purpose: "ordinary",
  read: "ready",
  loginHref: "/login",
  networks: ["base-mainnet"],
  network: "base-mainnet",
  wallets: [],
  claimed: true,
  recoverable: false,
  automatic: true,
  capDisplay,
  summary: { network: "base-mainnet", owner, asset: "0x0000000000000000000000000000000000000001", capDisplay, automatic: true },
  existing: true,
  onNetwork: noop,
  onConnect: noop,
  onChooseAnother: noop,
  onConfirm: noop,
  onAutomatic: noop,
  onReview: noop,
  onRecover: noop,
  onCreate: noop,
  onChangeReview: noop,
  onRegisterExisting: noop,
  onCheck: noop,
  onEnterHash: noop,
  onConfirmUnsent: noop,
  onClearUnreadable: noop,
  onReload: noop,
});

it("never shows one review's creation hash under another review", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(() => Promise.resolve(root.render(<VaultSetup {...props("0x1111111111111111111111111111111111111111")} />)));
  const input = host.querySelector("input");
  if (input === null) throw new Error("creation hash input");
  await act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return Promise.resolve();
  });
  expect(input.value).toBe("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  await act(() => Promise.resolve(root.render(<VaultSetup {...props("0x2222222222222222222222222222222222222222")} />)));
  expect(host.querySelector("input")?.value).toBe("");
  await act(() => Promise.resolve(root.render(<VaultSetup {...props("0x1111111111111111111111111111111111111111", "$200")} />)));
  expect(host.querySelector("input")?.value).toBe("");
  await act(() => Promise.resolve(root.unmount()));
  host.remove();
});
