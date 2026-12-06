import { Shield } from "lucide-react";
import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ProjectCardProps } from "./ProjectCard.tsx";

const pixel = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

export const meta: ComponentMeta<ProjectCardProps> = {
  args: {
    children: <a href="#umia" />,
    name: "Umia Protocol",
    description: "Onchain venture funding with milestone escrow.",
    amount: "2,500.00 USDC",
    note: "This month",
  },
  examples: {
    Monthly: { amount: "$1k", unit: "/mo", note: undefined },
    Preview: { children: undefined },
    Bounty: {
      image: pixel,
      lazy: true,
      icon: (
        <span role="img" aria-label="Security bounty" title="Security bounty">
          <Shield aria-hidden className="size-5.5" />
        </span>
      ),
      description: undefined,
      amount: "$50k",
      unit: "/ Critical",
      note: undefined,
    },
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      const [card, ...others] = canvas.getAllByRole("link");
      await userEvent.tab();
      await expect([document.activeElement, others, card?.getAttribute("href"), canvas.getByRole("link", { name: /^Umia Protocol/ })]).toEqual([card, [], "#umia", card]);
      await userEvent.tab();
      await expect(canvasElement.contains(document.activeElement)).toBe(false);
    },
    // spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
    Bounty: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await expect([canvas.getByRole("heading", { name: "Security bounty Umia Protocol" }).tagName, canvasElement.querySelector("img")?.getAttribute("loading")]).toEqual(["H3", "lazy"]);
    },
  },
};
