// spec/points/rewardWeights.md, "A month's net weight is its accepted-work credit less its applied debits"
import { describe, expect, it } from "vitest";
import type { Revision } from "../src/kernels/records/canonical.ts";
import { slopOctoberCensusText, type OfficialMerge } from "../src/rewardWeights/slopOctoberCensus.ts";

const official: OfficialMerge[] = [
  { id: "s1", number: 1, headSha: "a", mergedAt: "2026-10-02T00:00:00.000Z", acceptedSha: "a" },
  { id: "s2", number: 2, headSha: "b", mergedAt: "2026-10-03T00:00:00.000Z", acceptedSha: "b" },
  { id: "s3", number: 3, headSha: "c", mergedAt: "2026-10-04T00:00:00.000Z", acceptedSha: "c" },
  { id: "s4", number: 4, headSha: "d", mergedAt: "2026-10-05T00:00:00.000Z", acceptedSha: "d" },
];

const winning = (key: string, source: OfficialMerge): Revision =>
  ({
    id: `rev-${key}`,
    award: {
      key,
      actor: { id: "actor", login: "actor" },
      amount: 10,
      occurredAt: source.mergedAt,
      sourceId: source.id,
      sourceUrl: `https://github.com/acme/widgets/pull/${source.number}`,
    },
  }) as unknown as Revision;

describe("october census text", () => {
  it("orders paying awards by code units, not the runtime collation", () => {
    const text = slopOctoberCensusText("acme/widgets", "node", "2026-10-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z", official, [
      winning("a", official[0] as OfficialMerge),
      winning("B", official[1] as OfficialMerge),
      winning("_", official[2] as OfficialMerge),
      winning("Z", official[3] as OfficialMerge),
    ]);
    const parsed = JSON.parse(text) as { paying: Array<Array<unknown>> };
    expect(parsed.paying.map((row) => row[1])).toEqual(["B", "Z", "_", "a"]);
  });
});
