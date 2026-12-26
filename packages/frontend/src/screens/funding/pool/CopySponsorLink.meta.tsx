import { expect, fn, screen, userEvent } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { CopySponsorLinkProps } from "./CopySponsorLink.tsx";

const onCopy = fn((_text: string) => Promise.resolve());
const refuse = () => Promise.reject(new Error("The browser refused."));

export const meta: ComponentMeta<CopySponsorLinkProps> = {
  args: { origin: "https://slop.cash", slug: "nanoui", open: true, onCopy },
  examples: { Refused: { onCopy: refuse }, Paused: { open: false } },
  play: {
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Default: async () => {
      onCopy.mockClear();
      await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await expect(await screen.findByRole("button", { name: /Copied/u })).toBeTruthy();
      await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
      await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await expect(onCopy.mock.calls).toEqual([["https://slop.cash/projects/nanoui/fund?months=1"], ["https://slop.cash/projects/nanoui/fund?months=3"]]);
      await expect(screen.queryByRole("textbox")).toBeNull();
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Refused: async () => {
      await userEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await expect(await screen.findByRole("textbox", { name: "Your browser refused to copy. Copy this address yourself" })).toHaveProperty("value", "https://slop.cash/projects/nanoui/fund?months=1");
    },
    // spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
    Paused: async () => {
      await expect([screen.getByText("You can send a sponsor a link once the project is active.").tagName, screen.queryByRole("button")]).toEqual(["P", null]);
    },
  },
};
