// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record cycle contributors", () => {
  it(`counts each named contributor once, not each allocation row (${citation})`, () => {
    const result = aggregateCycle("slop", "2026-11", ["proposal.json"], {
      "proposal.json": {
        kind: "reward-allocation",
        allocations: [
          { actor: { id: "1" } },
          { actor: { id: "1" } },
          { actor: { id: "  " } },
          { actor: null },
          {},
          { actor: { login: " alice " } },
          { actor: { login: "alice" } },
        ],
      },
    });
    expect(result.contributors).toBe(2);
    expect(result.actors).toEqual(["1", "alice"]);
  });

  it(`still counts distinct contributors named by id or login (${citation})`, () => {
    const result = aggregateCycle("slop", "2026-11", ["proposal.json"], {
      "proposal.json": {
        kind: "reward-allocation",
        allocations: [{ actor: { id: "1", login: "alice" } }, { actor: { login: "bob" } }],
      },
    });
    expect(result.contributors).toBe(2);
    expect(result.actors).toEqual(["1", "bob"]);
  });
});
