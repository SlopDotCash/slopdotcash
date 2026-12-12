import { expect, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { NetworkMarkProps } from "./NetworkMark.tsx";

type Context = { args: NetworkMarkProps; canvasElement: HTMLElement };

async function markBesideName({ args, canvasElement }: Context) {
  const canvas = within(canvasElement);
  await expect(canvas.getByText(args.network)).toBeVisible();
  await expect(canvasElement.querySelector("svg")).not.toBeNull();
}

export const meta: ComponentMeta<NetworkMarkProps> = {
  args: { network: "Base" },
  examples: {
    Ethereum: { network: "Ethereum" },
    "Robinhood Chain": { network: "Robinhood Chain" },
    Solana: { network: "Solana" },
    "Mark only": { network: "Solana", showName: false, size: "lg" },
    "Base Sepolia (test)": { network: "Base Sepolia (test)" },
    "Ethereum Sepolia (test)": { network: "Ethereum Sepolia (test)" },
    "Robinhood Chain Testnet (test)": { network: "Robinhood Chain Testnet (test)" },
    "Solana Devnet (test)": { network: "Solana Devnet (test)" },
    "Solana Testnet (test)": { network: "Solana Testnet (test)" },
  },
  play: {
    "Base Sepolia (test)": markBesideName,
    "Ethereum Sepolia (test)": markBesideName,
    "Robinhood Chain Testnet (test)": markBesideName,
    "Solana Devnet (test)": markBesideName,
    "Solana Testnet (test)": markBesideName,
  },
};
