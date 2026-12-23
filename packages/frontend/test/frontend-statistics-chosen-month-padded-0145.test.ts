// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
const pull = (id: string, state: string, openedAt: string, outcomeAt: string) => ({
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
    pull("PR_dec", "merged", "2026-12-01T10:00:00.000Z", "2026-12-03T12:00:00.000Z"),
    pull("PR_nov_1", "merged", "2026-11-10T10:00:00.000Z", "2026-11-12T10:00:00.000Z"),
    pull("PR_nov_2", "closed", "2026-11-11T10:00:00.000Z", "2026-11-13T10:00:00.000Z"),
  ],
} as never;
describe("statistics month asked for padded", () => {
  it("still selects that month and only its pulls", () => {
    const summary = summarizeModelOutcomes(snapshot, { month: " 2026-11 " });
    expect(summary.month).toBe("2026-11");
    expect(summary.totals.openedPullRequests).toBe(2);
    expect(summary.totals.mergedPullRequests).toBe(1);
    expect(summary.totals.closedPullRequests).toBe(1);
    expect(summarizeModelOutcomes(snapshot, { month: "\t2026-12\n" }).month).toBe("2026-12");
  });
  it("still falls back for an unknown month", () => {
    expect(summarizeModelOutcomes(snapshot, { month: " 2025-01 " }).month).toBe(
      summarizeModelOutcomes(snapshot, { month: "2025-01" }).month,
    );
    expect(summarizeModelOutcomes(snapshot, { month: "2026-11" }).totals.openedPullRequests).toBe(2);
  });
});
