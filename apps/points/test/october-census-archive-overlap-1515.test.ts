// spec/points/rewardWeights.md, "A month's net weight is its accepted-work credit less its applied debits"
import { expect, test } from "vitest";
import { slopOctoberCensusText } from "../src/rewardWeights/slopOctoberCensus.ts";

const from = "2026-10-01T00:00:00.000Z";
const through = "2026-11-01T00:00:00.000Z";
const mergedAt = "2026-10-15T00:00:00.000Z";
const official = [{ id: "live-a", number: 10, headSha: "a".repeat(40), mergedAt, acceptedSha: "b".repeat(40) }];
const winning = [{
  id: "revision-1",
  previous: null,
  recordedAt: mergedAt,
  sourceDigest: "c".repeat(64),
  sourceRule: "merged-pull-request",
  award: {
    key: "award-1",
    actor: { id: "actor-1", login: "alice" },
    projectId: "slopdotcash",
    category: "merged-pull-request",
    amount: 10,
    occurredAt: mergedAt,
    sourceId: "archived-b",
    sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/10",
    workUnitId: "work-1",
    provisional: false,
  },
}];
const archiveWith = (number: number) => ({
  evidenceSha256: "d".repeat(64),
  sources: [{ id: "archived-b", number, headSha: "e".repeat(40), mergedAt, acceptedSha: "f".repeat(40), winners: [{ key: "award-1", revisionId: "revision-1" }] }],
});

test("an archived source naming a pull request already in the live census is refused as an overlap", () => {
  expect(() => slopOctoberCensusText("SlopDotCash/slopdotcash", "node-1", from, through, official, winning, archiveWith(10)))
    .toThrow("overlaps the live Slop October census");
});

test("an archived source for a pull request outside the live census still resolves its award", () => {
  const moved = [{ ...winning[0], award: { ...winning[0].award, sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/11" } }];
  const text = slopOctoberCensusText("SlopDotCash/slopdotcash", "node-1", from, through, official, moved, archiveWith(11));
  expect(JSON.parse(text).paying).toHaveLength(1);
});
