// spec/settlement/payoutExclusions.md, "A project's exclusion list starts empty and is revised only for later months"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { exclusionsOf, manifestOf } from "../src/monthly/store.vibe";

const manifest = (payoutExclusions: unknown) => JSON.stringify({
  id: "eliza",
  status: "active",
  reward: { kind: "monthly-pool", payoutExclusions },
});

const entry = (changes: Record<string, unknown> = {}) => ({
  actorId: "42",
  relationship: "owner",
  fromCycle: "2026-12",
  untilCycle: "2027-02",
  ...changes,
});

describe("manifestOf payout exclusions", () => {
  it('refuses an exclusion that names no actor or month it covers instead of reading it as open-ended or from period zero (spec/settlement/payoutExclusions.md, "A project\'s exclusion list starts empty and is revised only for later months")', async () => {
    for (const invalid of [
      entry({ untilCycle: "2027-13" }),
      entry({ untilCycle: "2026-12" }),
      entry({ untilCycle: "2026-11" }),
      entry({ fromCycle: "soon" }),
      entry({ actorId: "0" }),
      entry({ actorId: "not-an-actor" }),
      entry({ actorId: "9007199254740993" }),
    ]) {
      await expect(Effect.runPromise(manifestOf("eliza", manifest([invalid])))).rejects.toThrow();
    }
  });

  it("still reads bounded, open-ended and empty exclusion lists", async () => {
    const bounded = await Effect.runPromise(manifestOf("eliza", manifest([entry()])));
    expect(exclusionsOf(bounded)).toEqual([{ actor: 42, relationship: "ProjectOwner", fromPeriod: 202612, untilPeriod: 202702 }]);
    const open = await Effect.runPromise(manifestOf("eliza", manifest([entry({ untilCycle: null })])));
    expect(exclusionsOf(open)).toEqual([{ actor: 42, relationship: "ProjectOwner", fromPeriod: 202612, untilPeriod: 0 }]);
    const empty = await Effect.runPromise(manifestOf("eliza", manifest([])));
    

    await expect(
      Effect.runPromise(manifestOf("eliza", manifest([entry(), entry({ fromCycle: "2027-01" })]))),
    ).rejects.toThrow();
    const adjacent = await Effect.runPromise(
      manifestOf("eliza", manifest([entry(), entry({ fromCycle: "2027-02", untilCycle: "2027-03" })])),
    );
    expect(exclusionsOf(adjacent)).toHaveLength(2);
    const otherActor = await Effect.runPromise(
      manifestOf("eliza", manifest([entry(), entry({ actorId: "43", fromCycle: "2027-01" })])),
    );
    expect(exclusionsOf(otherActor)).toHaveLength(2);









    expect(exclusionsOf(empty)).toEqual([]);  });});
