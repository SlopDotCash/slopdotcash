import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
describe("outcome month impossible", () => {
  it("an impossible outcome month is not an available month", () => {
    const pull = (id: string, outcomeAt: string) => ({ id, state: "merged", openedAt: outcomeAt, outcomeAt, models: [], clients: [], actorId: null, signed: false });
    const snapshot = { attributions: [], ledger: [], pullRequestOutcomes: [pull("1", "2026-13-01T00:00:00.000Z"), pull("2", "2026-12-01T00:00:00.000Z")] } as never;
    expect(summarizeModelOutcomes(snapshot).availableMonths).toEqual(["2026-12"]);
  });
});
