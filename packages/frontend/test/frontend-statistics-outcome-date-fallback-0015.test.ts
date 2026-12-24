// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";

const pull = (id: string, state: string, openedAt: string, outcomeAt: string | null) => ({
  id,
  repository: "elizaOS/eliza",
  number: 1,
  state,
  openedAt,
  outcomeAt,
  actorId: "U_alice",
  models: ["openai/gpt-5"],
  clients: ["codex"],
  signed: false,
});

const snapshot = {
  attributions: [],
  ledger: [],
  pullRequestOutcomes: [
    pull("PR_empty_outcome", "merged", "2026-11-10T10:00:00.000Z", ""),
    pull("PR_unusable_outcome", "closed", "2026-11-11T10:00:00.000Z", "not-a-date"),
    pull("PR_december_outcome", "merged", "2026-11-28T10:00:00.000Z", "2026-12-03T12:00:00.000Z"),
  ],
} as never;

describe("statistics pull outcome date fallback", () => {
  it("counts a pull with no usable outcome date in its opened month", () => {
    const summary = summarizeModelOutcomes(snapshot, { month: "2026-11" });
    expect(summary.availableMonths).toContain("2026-11");
    expect(summary.month).toBe("2026-11");
    expect(summary.totals.openedPullRequests).toBe(2);
    expect(summary.totals.mergedPullRequests).toBe(1);
    expect(summary.totals.closedPullRequests).toBe(1);
  });

  it("still counts an ordinary pull in its outcome month, not its opened month", () => {
    const summary = summarizeModelOutcomes(snapshot, { month: "2026-12" });
    expect(summary.month).toBe("2026-12");
    expect(summary.totals.openedPullRequests).toBe(1);
    expect(summary.totals.mergedPullRequests).toBe(1);
    expect(summary.totals.closedPullRequests).toBe(0);
  });
});
