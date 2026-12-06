// spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"
import type { LiveFootprint, WhoBuildsSnapshot } from "./WhoBuilds.tsx";

export const whoBuilds: WhoBuildsSnapshot = {
  generatedAt: "2026-09-17",
  externalReposExMass: 1_204,
  externalPrsExMass: 9_317,
  aiRepoMedianStars: 41,
  aiRepoShareUnder10: 0.37,
  cohorts: [{ size: 412, classifiable: 360, aiPrimary: 151, aiExternalPr: 98 }],
  focus: [
    { area: "AI agents and LLM tooling", repos: 380, prs: 4_210, primaryContributors: 151 },
    { area: "Web and apps", repos: 290, prs: 2_030, primaryContributors: 97 },
  ],
  recognizable: [{ repo: "vercel/next.js", prs: 12, stars: 131_000 }],
  massAccounts: [{}, {}],
};

export const live: LiveFootprint = {
  contributors: 188,
  windowDays: 35,
  scoredEvents: 2_400,
  mergedPullRequests: 900,
  mergedPullRequestsWithModel: 612,
  minimumSample: 5,
  months: [
    {
      month: "2026-12",
      openedPullRequests: 56,
      mergedPullRequests: 38,
      closedPullRequests: 14,
      models: [
        { name: "anthropic/claude-opus-4.5", opened: 26, merged: 20, closed: 4, decided: 24, mergeRate: 20 / 24 },
        { name: "openai/gpt-5", opened: 20, merged: 12, closed: 6, decided: 18, mergeRate: 12 / 18 },
      ],
      clients: [
        { name: "claude-code", opened: 28, merged: 22, closed: 4, decided: 26, mergeRate: 22 / 26 },
        { name: "codex", opened: 18, merged: 11, closed: 6, decided: 17, mergeRate: 11 / 17 },
      ],
    },
    {
      month: "2026-11",
      openedPullRequests: 34,
      mergedPullRequests: 24,
      closedPullRequests: 8,
      models: [
        { name: "anthropic/claude-sonnet-4.5", opened: 20, merged: 15, closed: 4, decided: 19, mergeRate: 15 / 19 },
      ],
      clients: [
        { name: "claude-code", opened: 20, merged: 15, closed: 4, decided: 19, mergeRate: 15 / 19 },
      ],
    },
  ],
};
