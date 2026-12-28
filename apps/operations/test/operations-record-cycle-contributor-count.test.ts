// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe(`record cycle contributor count (${citation})`, () => {
  it("counts each contributor once, not each allocation row", () => {
    const cycle = aggregateCycle("alpha", "2026-12", ["proposal.json"], {
      "proposal.json": {
        kind: "reward-allocation",
        allocations: [
          { actor: { id: "actor-a", login: "a" } },
          { actor: { id: "actor-a", login: "a" } },
          { actor: { login: "b" } },
          null,
          {},
        ],
      },
    });
    expect(cycle.contributors).toBe(2);
  });

  it("keeps the count for distinct contributors", () => {
    const cycle = aggregateCycle("alpha", "2026-12", ["proposal.json"], {
      "proposal.json": {
        allocations: [{ actor: { id: "actor-a" } }, { actor: { id: "actor-b" } }],
      },
    });
    expect(cycle.contributors).toBe(2);
    expect(cycle.actors).toEqual(["actor-a", "actor-b"]);
  });
});
