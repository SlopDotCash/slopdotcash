import { expect, userEvent, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { IdentityProps } from "./Identity.tsx";

export const meta: ComponentMeta<IdentityProps> = {
  args: { login: "octocat" },
  examples: {
    Linked: { href: "#octocat", detail: "Maintainer" },
    Small: { size: "sm" },
    Profile: { size: "lg", detail: "Joined October 2026" },
  },
  play: {
    Linked: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.tab();
      const link = within(canvasElement).getByRole("link", { name: "octocat" });
      await expect([document.activeElement, link.getAttribute("href")]).toEqual([link, "#octocat"]);
      await userEvent.tab();
      await expect(canvasElement.contains(document.activeElement)).toBe(false);
    },
  },
};
