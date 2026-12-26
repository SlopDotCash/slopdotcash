import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { walletHash } from "./fixtures.ts";
import type { ProvisionalDepositProps } from "./VaultSetup.tsx";

const owner = "0x5e1f0000000000000000000000000000000000b0";
const onDeposit = fn();
const onClearProvisional = fn();
const onSuggestion = fn();

export const meta: ComponentMeta<ProvisionalDepositProps> = {
  args: {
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
  },
  examples: {
    Reviewed: {},
    Suggested: { review: undefined, suggested: [{ label: "1 month", amount: "1000" }, { label: "3 months", amount: "3000" }], suggestion: "1 month", amount: "1000", onSuggestion },
    Unsent: { review: undefined, pending: { action: "Deposit", hash: "", sent: false }, onConfirmUnsent: onClearProvisional },
  },
  play: {
    // spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
    Reviewed: async () => {
      onDeposit.mockClear();
      await expect(screen.getByRole("heading", { name: /^Fund this project/ })).toBeTruthy();
      await userEvent.click(screen.getByRole("button", { name: "Approve exact token amount in wallet" }));
      await expect([onDeposit.mock.calls.length, screen.queryByRole("button", { name: "Confirm deposit in wallet" })]).toEqual([1, null]);
    },
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Suggested: async () => {
      onSuggestion.mockClear();
      await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
      await expect(onSuggestion.mock.calls).toEqual([["3 months"]]);
    },
    // spec/frontend/provisionalVault.md, "Only the owner opens the provisional token deposit prompt, after storage saves its attempt"
    Unsent: async () => {
      onClearProvisional.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Nothing was sent?" }));
      await userEvent.click(screen.getByRole("button", { name: "Not sent — clear" }));
      await expect(onClearProvisional).toHaveBeenCalledTimes(1);
    },
  },
};
