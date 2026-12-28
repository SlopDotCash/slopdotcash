// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateCycle, aggregateMonths } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const cycle = (allocations: ReadonlyArray<unknown>) =>
  aggregateCycle("proj", "2026-12", ["proposal.json"], {
    "proposal.json": { kind: "reward-allocation", allocations },
  });

describe("cycle actor names aggregate", () => {
  it(`names a padded actor id as the contributor it spells (${citation})`, () => {
    const r = cycle([
      { actor: { id: " alice ", login: "alice" } },
      { actor: { id: "alice" } },
      { actor: { id: " ", login: " bob " } },
      { actor: { id: "", login: "carol" } },
      { actor: { login: "  " } },
    ]);
    expect(r.actors).toEqual(["alice", "alice", "bob", "carol"]);
    expect(aggregateMonths([r], {})[0]?.uniqueContributors).toBe(3);
  });

  it(`keeps plain actor ids and logins unchanged (${citation})`, () => {
    const r = cycle([{ actor: { id: "alice" } }, { actor: { login: "bob" } }]);
    expect(r.actors).toEqual(["alice", "bob"]);
    expect(aggregateMonths([r], {})[0]?.uniqueContributors).toBe(2);
  });
});
