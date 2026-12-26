import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { WalletChooserProps } from "@repo/ui";

const metamask = { id: "io.metamask", name: "MetaMask" };
const address = "0x8f3a1c9e2b7d4f6a0c5e8b1d3f7a9c2e4b6d8f0a";
const onConnect = fn();

export const meta: ComponentMeta<WalletChooserProps> = {
  args: { legend: "Choose a wallet", wallets: [metamask], onConnect },
  examples: { Connected: { address } },
  play: {
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Default: async () => {
      onConnect.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Connect MetaMask" }));
      await expect(onConnect.mock.calls).toEqual([[metamask]]);
    },
    // spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
    Connected: async () => {
      await expect(screen.getByText("Your wallet")).toBeTruthy();
      await expect([screen.getByRole("group", { name: "Your wallet" }).textContent, screen.queryByRole("button", { name: /^Connect/u })]).toEqual([address, null]);
    },
  },
};
