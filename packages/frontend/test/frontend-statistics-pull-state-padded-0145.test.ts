// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { summarizeModelOutcomes } from "../src/projections/statistics.ts";
const pull = (id: string, state: string) => ({
  id,
  repository: "elizaOS/eliza",
  number: 1,
  state,
  openedAt: "2026-12-01T10:00:00.000Z",
  outcomeAt: "2026-12-03T12:00:00.000Z",
  actorId: "U_alice",
  models: ["openai/gpt-5"],
  clients: ["codex"],
  signed: false,
});
const snapshot = (states: ReadonlyArray<string>) =>
  ({ attributions: [], ledger: [], pullRequestOutcomes: states.map((state, index) => pull(`PR_${index}`, state)) }) as never;
describe("pull outcome recorded padded", () => {
  it("still counts merged and closed pulls", () => {
    const summary = summarizeModelOutcomes(snapshot([" Merged ", "Closed", "open"]));
    expect(summary.totals.openedPullRequests).toBe(3);
    expect(summary.totals.mergedPullRequests).toBe(1);
    expect(summary.totals.closedPullRequests).toBe(1);
    expect(summary.models[0]?.mergedPullRequests).toBe(1);
    expect(summary.models[0]?.closedPullRequests).toBe(1);
    expect(summary.clients[0]?.mergedPullRequests).toBe(1);
  });
  it("still counts an open or unknown state as neither", () => {
    const summary = summarizeModelOutcomes(snapshot([" open ", "unknown", "merged"]));
    expect(summary.totals.openedPullRequests).toBe(3);
    expect(summary.totals.mergedPullRequests).toBe(1);
    expect(summary.totals.closedPullRequests).toBe(0);
  });
});
