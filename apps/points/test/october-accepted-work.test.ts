// spec/points/rewardWeights.md, "A month's net weight is its accepted-work credit less its applied debits"
import assert from "node:assert/strict";
import { slopOctoberCensusText } from "../src/rewardWeights/slopOctoberCensus.ts";
import { test, expect } from "vitest";
import type { Award, Journal, Revision } from "../src/kernels/records/canonical.ts";
import { octoberAcceptedWork } from "../src/rewardWeights/octoberProjection.ts";

const from = "2026-10-10T00:00:00.000Z";
const node = (user: number) => Buffer.from(`04:User${user}`).toString("base64");
const alice = { id: node(42), login: "alice" };
const bob = { id: node(43), login: "bob" };

function row(key: string, changes: Partial<Award> = {}, decision?: Revision["decision"]): Revision {
  const award = {
    key,
    actor: alice,
    projectId: "eliza",
    category: "merged-pull-request",
    amount: 30,
    occurredAt: "2026-10-15T00:00:00.000Z",
    sourceId: `PR_${key}`,
    sourceUrl: "",
    workUnitId: `wu_${key}`,
    provisional: true,
    ...changes,
  };
  const revision = { id: key, previous: null, recordedAt: award.occurredAt, sourceDigest: "0".repeat(64), sourceRule: "slop-score-v2", award };
  return decision === undefined ? revision : { ...revision, decision };
}

function calculate(revisions: Revision[]) {
  const journal: Journal = {
    schemaVersion: "1", ruleVersion: "slop-points-v1", generatedAt: "2026-11-15T00:00:00.000Z", coverage: [], revisions,
  };
  return octoberAcceptedWork(journal, "eliza", from, (url) => url.includes("review-") ? "elizaos/eliza/pull/1" : undefined);
}

test("October weights follow latest revisions, deduplicate across the full journal and omit prior settlement", () => {
  const { weights, identities } = calculate([
    row("original", { amount: 90 }),
    row("original", { amount: 40 }),
    row("older", { workUnitId: "shared", occurredAt: "2026-10-01T00:00:00.000Z", amount: 30 }),
    row("later", { workUnitId: "shared", amount: 30 }),
    row("next", { occurredAt: "2026-11-01T00:00:00.000Z" }),
    row("other", { projectId: "feed" }),
    row("paid", { category: "payout-received" }),
    row("debit", { category: "slopbot-penalty", amount: -5 }),
    row("known", { actor: bob, occurredAt: "2026-09-01T00:00:00.000Z" }),
  ]);
  expect([...weights]).toEqual([["42", { githubNodeId: alice.id, acceptedWorkPoints: 35 }]]);
  expect(identities.get("43")).toBe(bob.id);
});

test("October assessed value retains the author at zero and suppresses equivalent evaluated review credit", () => {
  const assessed = { sourceId: "value:decision", effectiveAt: from, reason: "Reviewed", delta: 0 };
  const { weights, identities } = calculate([
    row("ordinary-review", { category: "substantive-review", sourceUrl: "https://github.com/elizaos/eliza/pull/1#pullrequestreview-1" }),
    row("evaluated-review", { category: "evaluated-contribution", sourceUrl: "https://github.com/ELIZAOS/eliza/pull/1#pullrequestreview-2", amount: 20 }),
    row("assessed-october", { workUnitId: "cross-month-unit", amount: 25 }, assessed),
    row("assessed-november", { workUnitId: "cross-month-unit", amount: 200, occurredAt: "2026-11-12T00:00:00.000Z" }, assessed),
    row("zero", { actor: bob, amount: 0 }, assessed),
    row("debit", { actor: bob, category: "slopbot-penalty", amount: -5 }),
  ]);
  expect(weights.get("42")?.acceptedWorkPoints).toBe(45);
  expect(weights.get("43")?.acceptedWorkPoints).toBe(0);
  expect(identities.get("43")).toBe(bob.id);
});


test("Slop October refuses all seven paying winners omitted from the live merged census", () => {
  const repository = "SlopDotCash/slopdotcash";
  const repositoryNodeId = "R_kgDOTqq9PQ";
  const cutoff = "2026-11-01T00:00:00.000Z";
  const from = "2026-09-27T00:00:00.000Z";
  const cases = [1792, 1806, 1807, 1813, 1819, 1843, 1856];
  const mergedAt = "2026-10-30T03:01:43.000Z";
  const recorded = cases.map((number) => ({ id: `PR_${number}`, number, headSha: "1".repeat(40), mergedAt, acceptedSha: "2".repeat(40) }));
  const live = [{ id: "PR_live", number: 1000, headSha: "3".repeat(40), mergedAt, acceptedSha: "4".repeat(40) }];
  const winners = recorded.map(({ id, number }) => ({
    id: number.toString(16).padStart(64, "0"), previous: null, recordedAt: mergedAt, sourceDigest: "5".repeat(64), sourceRule: "fixture",
    award: { key: String(number).padStart(64, "0"), actor: { id: "MDQ6VXNlcjQy", login: "fixture" }, projectId: "slopdotcash",
      category: "merged-pull-request", amount: 30, occurredAt: mergedAt, sourceId: id,
      sourceUrl: `https://github.com/${repository}/pull/${number}`, workUnitId: `work-${number}`, provisional: true },
  }));
  for (const winning of winners) {
    assert.throws(() => slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, live, [winning]), /resolved protected archive disposition/);
  }
  const complete = slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, [...live, ...recorded], winners);
  const paying = winners.map(({ id, award }) => [award.sourceId, award.key, id, award.actor.id, award.amount, award.occurredAt]);
  const completePayload: unknown = JSON.parse(complete);
  expect(completePayload).toMatchObject({ paying });
  assert.equal(complete, slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, [...recorded].reverse().concat(live), [...winners].reverse()));
  assert.throws(() => slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, [...live, ...recorded.slice(1)], winners), /resolved protected archive disposition/);
  const first = winners[0];
  const rebound = [{ ...first, id: "9".repeat(64) }, ...winners.slice(1)];
  assert.notEqual(slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, [...live, ...recorded], rebound), complete);
  const authenticated = { evidenceSha256: "6".repeat(64), sources: recorded.map((row, index) => ({ ...row,
    winners: [{ key: winners[index].award.key, revisionId: winners[index].id }],
  })) };
  const augmented = slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, live, winners, authenticated);
  const augmentedPayload: unknown = JSON.parse(augmented);
  expect(augmentedPayload).toMatchObject({ official: live, paying });
  assert.notEqual(slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, live, winners,
    { ...authenticated, evidenceSha256: "7".repeat(64) }), augmented);
  assert.notEqual(slopOctoberCensusText(repository, repositoryNodeId, from, cutoff, live, winners,
    { ...authenticated, sources: [{ ...authenticated.sources[0], acceptedSha: "c".repeat(40) }, ...authenticated.sources.slice(1)] }), augmented);
});

test("October census archive sources cannot reuse a live merge number (spec/points/rewardWeights.md, \"A month's net weight is its accepted-work credit less its applied debits\")", () => {
  const official = [{ id: "PR_live", number: 7, headSha: "a".repeat(40), mergedAt: "2026-10-15T00:00:00.000Z", acceptedSha: "b".repeat(40) }];
  const source = (number: number) => ({ id: "PR_archived", number, headSha: "c".repeat(40), mergedAt: "2026-10-16T00:00:00.000Z", acceptedSha: "d".repeat(40), winners: [] });
  const archive = (number: number) => ({ evidenceSha256: "e".repeat(64), sources: [source(number)] });
  assert.throws(() => slopOctoberCensusText("acme/widget", "R_1", from, "2026-11-01T00:00:00.000Z", official, [], archive(7)), /overlaps/);
  assert.match(slopOctoberCensusText("acme/widget", "R_1", from, "2026-11-01T00:00:00.000Z", official, [], archive(8)), /PR_live/);
});
