import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ContributorStandingsProps } from "./ContributorStandings.tsx";
import { current, failed, history, loading, nowMs, stale } from "./fixtures.ts";

export const meta: ComponentMeta<ContributorStandingsProps> = {
  args: { history: current(history), period: "month", query: "", page: 1, nowMs },
  examples: {
    Lifetime: { period: "lifetime" },
    NoMatch: { query: "zzz" },
    Compact: { compact: true, title: "Slop contributors" },
    Loading: { history: loading() },
    Failed: { history: failed() },
    Stale: { history: stale(history) },
    NotCollected: { history: current({ ...history, collectedThrough: null }) },
  },
  play: {
    // spec/points/publication.md, "The published Points name the newest instant their collected work reaches"
    Compact: async () => {
      await expect(screen.getByText("Nov 16, 2026, 14:19 UTC")).toBeTruthy();
    },
    // spec/points/publication.md, "The published Points name the newest instant their collected work reaches"
    NotCollected: async () => {
      await expect(screen.queryByText(/Counts work through/u)).toBeNull();
    },
    // spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
    Default: async () => {
      await expect(screen.getAllByRole("row")).toHaveLength(3);
      await expect([screen.queryByText("bob"), screen.queryByText("LalaLune")]).toEqual([null, null]);
    },
    // spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
    Lifetime: async () => {
      await expect(screen.getAllByRole("row")).toHaveLength(4);
      await expect(screen.getByText("carol")).toBeTruthy();
    },
    // spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
    NoMatch: async () => {
      await expect(screen.getByText("No results")).toBeTruthy();
    },
    // spec/frontend/requests.md, "Only the current request may publish its validated result"
    Failed: async () => {
      await expect([screen.getByRole("button", { name: "Retry points" }), screen.queryByText("No results")]).toEqual([expect.anything(), null]);
    },
  },
};
