// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
const client = (confidence: string) =>
  summarizeModelOutcomes({
    attributions: [{
      provider: "meta",
      model: "muse-spark-1.3",
      client: "muse",
      actor: { id: "1" },
      sourceId: "review-1",
      artifactId: "pr-1",
      run: { client: "muse", devicePublicKey: "device-1", runId: "run-1", usage: { confidence, outputTokens: 120 } },
    }],
    ledger: [],
  } as never).clients[0];
describe("run usage confidence recorded padded", () => {
  it("still counts the run's tokens as exact usage", () => {
    expect(client(" Exact ")?.signedRuns).toBe(1);
    expect(client(" Exact ")?.runsWithExactUsage).toBe(1);
    expect(client("\tEXACT\n")?.medianOutputTokens).toBe(120);
    expect(client("exact")?.runsWithExactUsage).toBe(1);
  });
  it("still leaves an estimated run out of the exact figures", () => {
    expect(client(" estimated ")?.signedRuns).toBe(1);
    expect(client(" estimated ")?.runsWithExactUsage).toBe(0);
    expect(client("estimated")?.medianOutputTokens).toBeNull();
  });
});
