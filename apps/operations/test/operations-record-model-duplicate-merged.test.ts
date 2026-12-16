// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateModels } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record model aggregation duplicate merged entries (${citation})`, () => {
  it("counts a repeated merged ledger entry once per actor in the top contributor share", () => {
    const attribution = (artifactId: string, actorId: string) => ({
      provider: "meta",
      model: "muse-spark",
      artifactId,
      actor: { id: actorId },
    });
    const merged = (sourceId: string, actorId: string) => ({
      category: "merged-pull-request",
      source: { id: sourceId },
      actor: { id: actorId },
    });
    const result = aggregateModels({
      attributions: [attribution("pr-1", "actor-a"), attribution("pr-2", "actor-b")],
      ledger: [merged("pr-1", "actor-a"), merged("pr-1", "actor-a"), merged("pr-2", "actor-b")],
    });
    expect(result.totals.mergedPullRequests).toBe(2);
    expect(result.top).toHaveLength(1);
    expect(result.top[0]?.mergedPullRequests).toBe(2);
    expect(result.top[0]?.topContributorShare).toBe(0.5);
  });
});
