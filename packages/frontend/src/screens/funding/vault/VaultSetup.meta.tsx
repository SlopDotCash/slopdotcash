import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { walletHash } from "./fixtures.ts";
import type { VaultSetupProps } from "./VaultSetup.tsx";

const onReview = fn();
const onCreate = fn();
const onConfirm = fn();
const onRegisterExisting = fn();
const onConfirmUnsent = fn();
const onEnterHash = fn();
const onCheck = fn();
const owner = "0x5e1f0000000000000000000000000000000000b0";
const summary = { network: "base-mainnet", owner, asset: "USDC", capDisplay: "1,000 USDC", automatic: true };

export const meta: ComponentMeta<VaultSetupProps> = {
  args: {
    purpose: "ordinary",
    read: "ready",
    loginHref: "/login?return=/projects/slop/manage",
    networks: ["base-mainnet", "solana-mainnet"],
    network: "base-mainnet",
    wallets: [{ id: "1", name: "Rabby" }],
    claimed: false,
    recoverable: true,
    automatic: true,
    capDisplay: "1,000 USDC",
    onNetwork: fn(),
    onConnect: fn(),
    onChooseAnother: fn(),
    onConfirm,
    onAutomatic: fn(),
    onReview,
    onRecover: fn(),
    onCreate,
    onChangeReview: fn(),
    onRegisterExisting,
    onCheck,
    onEnterHash,
    onConfirmUnsent,
    onClearUnreadable: fn(),
    onReload: fn(),
  },
  examples: {
    Loading: { read: "loading" },
    Disconnected: {},
    SignIn: { read: "signIn" },
    Unconfirmed: { address: owner, replacing: "0x5e1f0000000000000000000000000000000000d1" },
    Confirmed: { address: owner, claimed: true },
    Reviewed: { address: owner, claimed: true, summary },
    Existing: { claimed: true, summary, existing: true },
    Bounty: { purpose: "security-bounty", address: owner, claimed: true },
    Pending: { summary, pending: { hash: walletHash, unclear: false }, notice: "Creation sent. Check registration once it is finalized." },
    Unclear: { summary, pending: { hash: "", unclear: true } },
    RefusedCandidate: { summary, pending: { hash: walletHash, unclear: false, entered: true }, notice: "Registration could not be verified. Check again." },
  },
  play: {
    // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
    Disconnected: async () => {
      const shown = () => [screen.queryByRole("button", { name: "Recover existing vault" }) !== null, screen.queryByRole("button", { name: "Reload setup options" }) !== null];
      await expect([screen.getByRole("heading", { level: 3 }).textContent, screen.queryByRole("button", { name: "Create vault" }), screen.queryByRole("switch"), ...shown()]).toEqual(["Connect your wallet", null, null, false, false]);
      await userEvent.click(screen.getByRole("button", { name: "Having trouble?" }));
      await expect(shown()).toEqual([true, true]);
    },
    // spec/frontend/provisionalVault.md, "Reviewed identity and current chain evidence govern the form"
    Confirmed: async () => {
      onReview.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Create vault" }));
      await expect(onReview).toHaveBeenCalledTimes(1);
    },
    // spec/frontend/ownerVault.md, "The owner confirms the wallet for the chosen network in the setup form, and sees the address it replaces first"
    Unconfirmed: async () => {
      onConfirm.mockClear();
      await expect([screen.queryByRole("button", { name: "Create vault" }), screen.queryByRole("switch")]).toEqual([null, null]);
      await userEvent.click(screen.getByRole("button", { name: "Confirm this wallet" }));
      await expect(onConfirm).toHaveBeenCalledTimes(1);
    },
    // spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
    Existing: async () => {
      onRegisterExisting.mockClear();
      await userEvent.type(screen.getByRole("textbox", { name: "Creation transaction hash" }), walletHash);
      await userEvent.click(screen.getByRole("button", { name: "Check vault registration" }));
      await expect([onRegisterExisting.mock.calls, screen.queryByRole("button", { name: "Create vault in wallet" })]).toEqual([[[walletHash]], null]);
    },
    // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
    RefusedCandidate: async () => {
      onCheck.mockClear();
      onEnterHash.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Check transaction" }));
      await expect(onCheck).toHaveBeenCalledTimes(1);
      const corrected = "0x1d4c0a4b0e3c7d2f1e6a5b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708129c";
      await userEvent.type(screen.getByRole("textbox", { name: "Transaction hash" }), corrected);
      await userEvent.click(screen.getByRole("button", { name: "Check transaction" }));
      await expect([onCheck.mock.calls.length, onEnterHash.mock.calls]).toEqual([1, [[corrected]]]);
    },
    // spec/frontend/ownerVault.md, "Only a finalized matching result registers or counts, and a refusal or failed read keeps the saved request"
    Unclear: async () => {
      onConfirmUnsent.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Nothing was sent?" }));
      await userEvent.click(screen.getByRole("button", { name: "Not sent — clear" }));
      await expect(onConfirmUnsent).toHaveBeenCalledTimes(1);
    },
  },
};
