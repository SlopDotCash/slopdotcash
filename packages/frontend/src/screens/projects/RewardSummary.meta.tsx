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
  },
  play: {
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Default: async () => {
      await expect(screen.getByText(/\/mo$/u).textContent).toBe("$500 /mo");
    },
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Withdrawn: async () => {
      await expect([screen.getByText(/^Funds were withdrawn from the vault during December 2026/u), screen.getByText("Points only")].length).toBe(2);
    },
    // spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
    Unread: async () => {
      await expect([screen.getByText("Points only").textContent, screen.queryByText(/\$500/u)]).toEqual(["Points only", null]);
    },
    // spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"
    Unfunded: async () => {
      await expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual(["Unfunded: this project has no funded pool this month. Work here counts for Points only.", "Points only"]);
    },
    // spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"
    Promised: async () => {
      await expect(screen.getAllByRole("paragraph").map((line) => line.textContent)).toEqual(["Unfunded: this project has no funded pool this month. Work here counts for Points only.", "Points only"]);
    },
    // spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
    Shared: async () => {
      await expect(screen.getAllByRole("paragraph")).toHaveLength(2);
    },
  },
};
