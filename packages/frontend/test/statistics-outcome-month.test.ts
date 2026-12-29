// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";

const pull = (id: string, outcomeAt: string) => ({
  id,
  repository: "owner/repo",
  number: 1,
  state: "merged",
  openedAt: outcomeAt,
  outcomeAt,
  actorId: null,
  models: [],
  clients: [],
  signed: false,
});

describe("model outcome available months", () => {
  it("lists real calendar months newest first and selects the newest", () => {
    const summary = summarizeModelOutcomes(
      { attributions: [], ledger: [], pullRequestOutcomes: [pull("a", "2026-01-05T00:00:00.000Z"), pull("b", "2026-12-15T00:00:00.000Z")] },
      { month: "" },
    );
    expect(summary.availableMonths).toEqual(["2026-12", "2026-01"]);
    expect(summary.month).toBe("2026-12");
  });

  it("does not offer a month outside the calendar as the newest month", () => {
    const summary = summarizeModelOutcomes(
      {
        attributions: [],
        ledger: [],
        pullRequestOutcomes: [
          pull("a", "2026-12-15T00:00:00.000Z"),
          pull("b", "2026-13-01T00:00:00.000Z"),
          pull("c", "2026-00-10T00:00:00.000Z"),
        ],
      },
      { month: "" },
    );
    expect(summary.availableMonths).toEqual(["2026-12"]);
    expect(summary.month).toBe("2026-12");
  });
});
