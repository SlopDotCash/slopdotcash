import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { walletHash } from "./fixtures.ts";
import { ProvisionalDeposit, type ProvisionalDepositProps, type VaultSetupProps } from "./VaultSetup.tsx";

const onReview = fn();
const onCreate = fn();
const onConfirm = fn();
const onRegisterExisting = fn();
const onConfirmUnsent = fn();
const onEnterHash = fn();
const onCheck = fn();
const owner = "0x5e1f0000000000000000000000000000000000b0";
const summary = { network: "base-mainnet", owner, asset: "USDC", capDisplay: "1,000 USDC", automatic: true };
const onDeposit = fn();
const onClearProvisional = fn();
const onSuggestion = fn();
const included = "The vault is on Base but its creation is not finalized yet. You can fund it below now. A deposit counts once Base finalizes it.";
const provisional: ProvisionalDepositProps = {
  deployment: { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa", owner, asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", deploymentTransaction: walletHash },
  wallets: [{ id: "1", name: "Rabby" }],
  address: owner,
  amount: "250",
  review: { operation: "deposit", gross: 250_000_000n, fee: 0n, net: 250_000_000n, decimals: 6, freeBalance: 0n, approvalNeeded: true, resetAllowance: false, batch: false },
  onConnect: fn(),
  onChooseAnother: fn(),
  onAmount: fn(),
  onReview: fn(),
  onDeposit,
  onCheck: fn(),
  onEnterHash: fn(),
};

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
    ProvisionalDeposit: { summary, pending: { hash: walletHash, unclear: false }, notice: included, funding: <ProvisionalDeposit {...provisional} /> },
    ProvisionalSuggested: { summary, pending: { hash: walletHash, unclear: false }, funding: <ProvisionalDeposit {...provisional} review={undefined} suggested={[{ label: "1 month", amount: "1000" }, { label: "3 months", amount: "3000" }]} suggestion="1 month" amount="1000" onSuggestion={onSuggestion} /> },
    ProvisionalUnsent: { summary, pending: { hash: walletHash, unclear: false }, funding: <ProvisionalDeposit {...provisional} review={undefined} pending={{ action: "Deposit", hash: "", sent: false }} onConfirmUnsent={onClearProvisional} /> },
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
    // spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
    ProvisionalDeposit: async () => {
      onDeposit.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Approve exact token amount in wallet" }));
      await expect([onDeposit.mock.calls.length, screen.queryByRole("button", { name: "Confirm deposit in wallet" })]).toEqual([1, null]);
    },
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    ProvisionalSuggested: async () => {
      onSuggestion.mockClear();
      await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
      await expect(onSuggestion.mock.calls).toEqual([["3 months"]]);
    },
    // spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
    ProvisionalUnsent: async () => {
      onClearProvisional.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Nothing was sent?" }));
      await userEvent.click(screen.getByRole("button", { name: "Not sent — clear" }));
      await expect(onClearProvisional).toHaveBeenCalledTimes(1);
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
