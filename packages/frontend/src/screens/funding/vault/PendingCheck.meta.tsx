import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { walletHash } from "./fixtures.ts";
import type { PendingCheckProps } from "./PendingCheck.tsx";

const onCheck = fn();
const onEnterHash = fn();
const onConfirmUnsent = fn();

export const meta: ComponentMeta<PendingCheckProps> = {
  args: { action: "Deposit", hash: walletHash, canCheck: true, onCheck },
  examples: {
    Unclear: { hash: "", onEnterHash, onConfirmUnsent },
    EnteredCandidate: { onEnterHash },
    Disconnected: { canCheck: false },
    Reserving: { action: "Commitment", status: "Pending · don't resend" },
  },
  play: {
    // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
    Unclear: async () => {
      onEnterHash.mockClear();
      onConfirmUnsent.mockClear();
      const field = screen.getByRole("textbox", { name: "Transaction hash" });
      await userEvent.type(field, walletHash);
      await userEvent.click(screen.getByRole("button", { name: "Check transaction" }));
      const hiddenWhileTyped = screen.queryByRole("button", { name: "Nothing was sent?" });
      await userEvent.clear(field);
      await userEvent.click(screen.getByRole("button", { name: "Nothing was sent?" }));
      await userEvent.click(screen.getByRole("button", { name: "Not sent — clear" }));
      await expect([onEnterHash.mock.calls, hiddenWhileTyped, onConfirmUnsent.mock.calls.length]).toEqual([[[walletHash]], null, 1]);
    },
    // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
    EnteredCandidate: async () => {
      onCheck.mockClear();
      onEnterHash.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Check transaction" }));
      const corrected = "0x1d4c0a4b0e3c7d2f1e6a5b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f708129c";
      await userEvent.type(screen.getByRole("textbox", { name: "Transaction hash" }), corrected);
      await userEvent.click(screen.getByRole("button", { name: "Check transaction" }));
      await expect([onCheck.mock.calls.length, onEnterHash.mock.calls]).toEqual([1, [[corrected]]]);
    },
    // spec/frontend/ownerVault.md, "A wallet reply settles only its own attempt; an unclear one waits for the owner"
    Disconnected: async () => {
      onCheck.mockClear();
      await expect(screen.getByRole("button", { name: "Check transaction" })).toBeDisabled();
      await expect(onCheck).not.toHaveBeenCalled();
    },
  },
};
