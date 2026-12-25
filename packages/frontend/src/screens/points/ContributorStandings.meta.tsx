import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import type { ContributorStandingsProps } from "./ContributorStandings.tsx";
import { current, failed, history, loading, nowMs, stale } from "./fixtures.ts";

export const meta: ComponentMeta<ContributorStandingsProps> = {
  args: { history: current(history), measure: "ShareOfWork", period: "month", query: "", page: 1, nowMs },
  examples: {
    Lifetime: { period: "lifetime" },
    NoMatch: { query: "zzz" },
    Compact: { compact: true },
    Merged: { measure: "MergedPullRequests" },
    Loading: { history: loading() },
    Failed: { history: failed() },
    Stale: { history: stale(history) },
    NotCollected: { history: current({ ...history, collectedThrough: null }) },
  },
  play: {
    // spec/points/publication.md, "The published Points name the newest instant their collected work reaches"; spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"
    Compact: async () => {
      await expect(screen.getByText("Nov 16, 2026, 14:19 UTC")).toBeTruthy();
      await expect([screen.getAllByText("20.0%").length, screen.queryByRole("columnheader", { name: "Points" }), screen.getByRole("columnheader", { name: "Share so far" }).textContent]).toEqual([2, null, "Share so far"]);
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
    // spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"
    Merged: async () => {
      await expect([screen.getAllByRole("row").length, screen.queryByText("dave"), screen.queryByText("LalaLune"), screen.queryByRole("columnheader", { name: "Points" }), screen.getByRole("columnheader", { name: "Merged PRs" }).textContent]).toEqual([3, null, null, null, "Merged PRs"]);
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
