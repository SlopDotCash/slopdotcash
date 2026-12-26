// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes, summarizeMonthlyOutcomeRates } from "../src/projections/statistics.ts";

const pull = (id: string, outcomeAt: string) => ({
  id,
  repository: "elizaOS/eliza",
  number: 1,
  state: "merged" as const,
  openedAt: "2026-12-01T10:00:00.000Z",
  outcomeAt,
  actorId: "U_alice",
  models: ["openai/gpt-5"],
  clients: ["codex"],
  signed: false,
});

describe("outcome months", () => {
  it("a month that does not exist is not a month in the merge-rate table", () => {
    const snapshot = {
      attributions: [],
      ledger: [],
      pullRequestOutcomes: [
        pull("PR_dec", "2026-12-03T12:00:00.000Z"),
        pull("PR_month13", "2026-13-01T00:00:00.000Z"),
        pull("PR_month00", "2026-00-01T00:00:00.000Z"),
        pull("PR_month19", "2026-19-01T00:00:00.000Z"),
      ],
    };
    expect(summarizeModelOutcomes(snapshot).availableMonths).toEqual(["2026-12"]);
    expect(summarizeMonthlyOutcomeRates(snapshot).map((row) => row.month)).toEqual(["2026-12"]);
    expect(summarizeModelOutcomes(snapshot, { month: "2026-12" }).totals.mergedPullRequests).toBe(1);
  });
});
