import { describe, expect, it } from "vitest";
import { octoberAcceptedWork } from "../src/rewardWeights/octoberProjection.ts";
describe("october offset window", () => {
  it("counts an award by its instant, not its spelling", () => {
    const actorId = Buffer.from("04:User583231").toString("base64");
    const award = { key: "k1", projectId: "p1", category: "merged-pull-request", amount: 5, actor: { id: actorId }, occurredAt: "2026-11-01T01:00:00+02:00", sourceUrl: "https://example.test/pr/1", sourceId: "s1", workUnitId: "w1", provisional: false };
    const journal = { revisions: [{ award, decision: undefined }] } as never;
    const result = octoberAcceptedWork(journal, "p1", "2026-10-01T00:00:00.000Z", () => undefined);
    expect(result.winningMergedPulls).toHaveLength(1);
    expect([...result.weights.values()][0]?.acceptedWorkPoints).toBe(5);
  });
});
