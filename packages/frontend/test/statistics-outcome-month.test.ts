// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeMonthlyOutcomeRates } from "../src/projections/statistics.ts";

const snapshot = (outcomeAt: string) =>
  ({
    attributions: [],
    ledger: [],
    pullRequestOutcomes: [{ id: "owner/repo#1", state: "merged", models: [], clients: [], signed: false, openedAt: outcomeAt, outcomeAt }],
  }) as unknown as Parameters<typeof summarizeMonthlyOutcomeRates>[0];

describe("monthly outcome rates", () => {
  it("offers only real calendar months", () => {
    expect(summarizeMonthlyOutcomeRates(snapshot("2026-12-01T00:00:00Z")).map((row) => row.month)).toEqual(["2026-12"]);
    expect(summarizeMonthlyOutcomeRates(snapshot("2026-13-01T00:00:00Z"))).toEqual([]);
    expect(summarizeMonthlyOutcomeRates(snapshot("2026-00-01T00:00:00Z"))).toEqual([]);
  });
});
