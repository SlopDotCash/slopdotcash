import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { bountyProject, funded, honorProject, prizeProject, project, shareNotice, unfunded, unread, withdrawn } from "./fixtures.ts";
import type { RewardSummaryProps } from "./RewardSummary.tsx";

export const meta: ComponentMeta<RewardSummaryProps> = {
  args: { project, funding: funded, shareNotice: null },
  examples: {
    Withdrawn: { funding: withdrawn },
    Unread: { funding: unread },
    Bounty: { project: bountyProject },
    Prize: { project: prizeProject, funding: unread },
    Unfunded: { funding: unfunded },
    Promised: { project: honorProject, funding: unfunded },
    Shared: { shareNotice },
    SharedUnfunded: { shareNotice, funding: unfunded },
  },
  play: {
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Default: async () => {
      await expect(screen.getByText(/\/mo$/u).textContent).toBe("$500 /mo");
    },
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Withdrawn: async () => {
      await expect([screen.getByText(/^Funds were withdrawn from the vault during December 2026/u).tagName, screen.queryByText(/Points/u)]).toEqual(["P", null]);
    },
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Unread: async () => {
      await expect([screen.queryByText(/Points/u), screen.queryByText(/\$500/u)]).toEqual([null, null]);
    },
    // spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"
    Unfunded: async () => {
      await expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual(["Unfunded: this project has no funded pool this month. Work here is not paid unless the owner funds it."]);
    },
    // spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"
    Promised: async () => {
      await expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual(["Unfunded: this project has no funded pool this month. Work here is not paid unless the owner funds it."]);
    },
    // spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
    SharedUnfunded: async () => {
      await expect(screen.queryByText(/Maintainer share/u)).toBeNull();
    },
    // spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
    Shared: async () => {
      await expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual(["$500 /mo", "Paid in USDC", shareNotice]);
    },
  },
};
