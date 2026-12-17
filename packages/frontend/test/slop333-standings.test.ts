// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"; spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { compareDatedAwards, compareStandingRows, type JournalRow, standingHistory, standingRows, summaryHistory } from "../src/screens/points/standings.ts";

const alice = { id: "U_alice", login: "alice" };
const bob = { id: "U_bob", login: "bob" };
const at = "2026-11-10T00:00:00.000Z";
const row = (key: string, category: string, amount: number, extra: Partial<JournalRow["award"]> = {}, actor = alice): JournalRow => ({
  recordedAt: at,
  award: { key, actor, projectId: "slop", category, amount, occurredAt: at, ...extra },
});
const points = (revisions: ReadonlyArray<JournalRow>) =>
  standingRows(standingHistory({ generatedAt: at, revisions }), "lifetime", Date.parse(at)).map((r) => [r.actor.login, r.points]);
const monthPoints = (revisions: ReadonlyArray<JournalRow>, now: string) =>
  standingRows(standingHistory({ generatedAt: at, revisions }), "month", Date.parse(now)).map((r) => [r.actor.login, r.points]);

describe("slop333 standings counted totals", () => {
  it("an owner account under any recorded login leaves the public ranking and everyone else is ranked among themselves (spec/frontend/projections.md, \"A public ranking leaves out the owner accounts and ranks everyone else among themselves\")", () => {
    const owner = { id: "MDQ6VXNlcjE4NjMzMjY0", login: "LalaLune" };
    const history = standingHistory({
      generatedAt: at,
      revisions: [
        row("k-owner-old", "merged-pull-request", 90, {}, owner),
        { ...row("k-owner-new", "merged-pull-request", 60, {}, { ...owner, login: "renamed-owner" }), recordedAt: "2026-11-11T00:00:00.000Z" },
        row("k-shaw", "merged-pull-request", 70, {}, { id: "U_shaw", login: "ShawMakesMagic" }),
        row("k-alice", "merged-pull-request", 30),
        row("k-bob", "merged-pull-request", 30, {}, bob),
      ],
    });
    expect(standingRows(history, "lifetime", Date.parse(at)).map((r) => [r.rank, r.actor.login, r.points])).toEqual([[1, "alice", 30], [1, "bob", 30]]);
  });

  it("a review with a positive evaluated award for the same pull request counts once (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    expect(points([
      row("k-review", "substantive-review", 30, { sourceId: "PRR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-r1", provisional: false }),
      row("k-eval", "evaluated-contribution", 60, { sourceId: "eval-1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-e1", provisional: false }),
    ])).toEqual([["alice", 60]]);
  });

  it("two reviews of one pull request count once at the highest amount (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    expect(points([
      row("k-r1", "substantive-review", 30, { sourceId: "PRR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-r1", provisional: false }),
      row("k-r2", "substantive-review", 20, { sourceId: "PRR_2", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-2", workUnitId: "wu-r2", provisional: false }),
    ])).toEqual([["alice", 30]]);
  });

  it("a review and an evaluated award for different pull requests both count (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    expect(points([
      row("k-review", "substantive-review", 30, { sourceId: "PRR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-r1", provisional: false }),
      row("k-eval", "evaluated-contribution", 60, { sourceId: "eval-2", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/2#pullrequestreview-9", workUnitId: "wu-e2", provisional: false }),
    ])).toEqual([["alice", 90]]);
  });

  it("ordinary awards, penalties and revisions keep their totals (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    expect(points([
      row("k-1", "merged-pull-request", 100, { sourceId: "PR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/11", workUnitId: "wu-1", provisional: false }),
      row("k-2", "merged-pull-request", 50, { sourceId: "PR_2", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/12", workUnitId: "wu-2", provisional: false }),
      row("k-3", "substantive-review", 30, { sourceId: "PRR_9", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/9#pullrequestreview-9", workUnitId: "wu-r9", provisional: false }),
      row("k-4", "slopbot-penalty", -40, { sourceId: "pen-1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/11", workUnitId: "wu-p1", provisional: false }),
      row("k-5", "merged-pull-request", 10, { sourceId: "PR_5", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/15", workUnitId: "wu-5", provisional: false }),
      row("k-5", "merged-pull-request", 20, { sourceId: "PR_5", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/15", workUnitId: "wu-5", provisional: false }),
      row("k-6", "merged-pull-request", 70, { sourceId: "PR_6", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/16", workUnitId: "wu-6", provisional: false }, bob),
      row("k-7", "evaluated-contribution", 0, { sourceId: "eval-0", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/9#pullrequestreview-9", workUnitId: "wu-e0", provisional: false }),
    ])).toEqual([["alice", 160], ["bob", 70]]);
  });

  it("equal amounts in one group count in the earlier month (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    const revisions = [
      row("k-nov", "merged-pull-request", 50, { sourceId: "PR_21", workUnitId: "wu-shared", occurredAt: "2026-11-10T00:00:00.000Z" }),
      row("k-dec", "merged-pull-request", 50, { sourceId: "PR_22", workUnitId: "wu-shared", occurredAt: "2026-12-02T00:00:00.000Z" }),
    ];
    expect(points(revisions)).toEqual([["alice", 50]]);
    expect(monthPoints(revisions, "2026-11-15T00:00:00.000Z")).toEqual([["alice", 50]]);
    expect(monthPoints(revisions, "2026-12-15T00:00:00.000Z")).toEqual([]);
  });

  it("value-decided awards in one group count once per value month (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    const decided = (key: string, occurredAt: string) => ({
      recordedAt: at,
      award: { key, actor: alice, projectId: "slop", category: "merged-pull-request", amount: 50, occurredAt, sourceId: key, workUnitId: "wu-value" },
      decision: { sourceId: `value:${occurredAt.slice(0, 7)}` },
    });
    const revisions = [decided("k-vnov", "2026-11-10T00:00:00.000Z"), decided("k-vdec", "2026-12-02T00:00:00.000Z")];
    expect(points(revisions)).toEqual([["alice", 100]]);
    expect(monthPoints(revisions, "2026-11-15T00:00:00.000Z")).toEqual([["alice", 50]]);
    expect(monthPoints(revisions, "2026-12-15T00:00:00.000Z")).toEqual([["alice", 50]]);
  });
  it("penalties are bounded by the counted credit, not by uncounted awards (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    const december = row("k-dec", "merged-pull-request", 50, { sourceId: "PR_31", workUnitId: "wu-dec", occurredAt: "2026-12-02T00:00:00.000Z" });
    const suppressed = [
      row("k-review", "substantive-review", 30, { sourceId: "PRR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-r1", provisional: false }),
      row("k-eval", "evaluated-contribution", 60, { sourceId: "eval-1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-e1", provisional: false }),
      row("k-pen", "slopbot-penalty", -80, { sourceId: "pen-1", workUnitId: "wu-p1" }),
      december,
    ];
    expect(points(suppressed)).toEqual([["alice", 50]]);
    expect(standingHistory({ generatedAt: at, revisions: suppressed }).members[0]?.awards.map((award) => award.amount)).toEqual([50, 60, -80]);
    expect(points([
      row("k-r1", "substantive-review", 30, { sourceId: "PRR_1", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-1", workUnitId: "wu-r1", provisional: false }),
      row("k-r2", "substantive-review", 20, { sourceId: "PRR_2", sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/1#pullrequestreview-2", workUnitId: "wu-r2", provisional: false }),
      row("k-pen", "slopbot-penalty", -50, { sourceId: "pen-1", workUnitId: "wu-p1" }),
      december,
    ])).toEqual([["alice", 50]]);
    expect(points([
      row("k-m1", "merged-pull-request", 50, { sourceId: "PR_21", workUnitId: "wu-shared" }),
      row("k-m2", "merged-pull-request", 50, { sourceId: "PR_22", workUnitId: "wu-shared" }),
      row("k-pen", "slopbot-penalty", -80, { sourceId: "pen-1", workUnitId: "wu-p1" }),
      december,
    ])).toEqual([["alice", 50]]);
  });
  it("evidence and payout recognition do not add to monthly standings (spec/frontend/projections.md, \"Monthly and lifetime standings sum the same accepted-work history\")", () => {
    const merged = row("k-m10", "merged-pull-request", 10, { sourceId: "PR_41", workUnitId: "wu-m10" });
    expect(monthPoints([merged], at)).toEqual([["alice", 10]]);
    expect(monthPoints([
      merged,
      row("k-ev", "evidence", 30, { sourceId: "ev-1", workUnitId: "wu-ev" }),
      row("k-pay", "payout-received", 25, { sourceId: "payout-1", workUnitId: "wu-pay" }),
    ], at)).toEqual([["alice", 10]]);
  });
});

describe("standings tie and award order", () => {
  it("tied contributors order by actor ID code units, so the displayed order and the top-ten boundary do not depend on the viewer's collation (spec/frontend/projections.md, \"Monthly and lifetime standings sum the same accepted-work history\")", () => {
    const lower = { actor: { id: "U_ix9AAA", login: "lower" }, total: 30 };
    const upper = { actor: { id: "U_Ix9AAA", login: "upper" }, total: 30 };
    const higher = { actor: { id: "U_zzz", login: "higher" }, total: 50 };
    expect(standingRows(summaryHistory([lower, upper, higher]), "lifetime", Date.parse(at)).map((r) => [r.rank, r.actor.id, r.points])).toEqual([[1, "U_zzz", 50], [2, "U_Ix9AAA", 30], [2, "U_ix9AAA", 30]]);
    expect(compareStandingRows({ points: 30, actor: upper.actor }, { points: 30, actor: lower.actor })).toBeLessThan(0);
    expect(compareStandingRows({ points: 30, actor: lower.actor }, { points: 30, actor: lower.actor })).toBe(0);
  });

  it("a member's awards list newest first by instant, so a fractional-second award does not fall behind an earlier plain-second one (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    const plain = { occurredAt: "2026-11-10T00:00:00Z", amount: 10 };
    const fractional = { occurredAt: "2026-11-10T00:00:00.500Z", amount: 20 };
    const laterDay = { occurredAt: "2026-11-11T00:00:00.000Z", amount: 30 };
    expect([plain, fractional, laterDay].sort(compareDatedAwards).map((a) => a.amount)).toEqual([30, 20, 10]);
    const history = standingHistory({ generatedAt: at, revisions: [
      row("k-plain", "merged-pull-request", 10, { occurredAt: plain.occurredAt }),
      row("k-frac", "merged-pull-request", 20, { occurredAt: fractional.occurredAt }),
    ] });
    expect(history.members[0]?.awards.map((a) => a.amount)).toEqual([20, 10]);
  });

  it("awards whose timestamps do not parse still order newest-first by spelling, never oldest-first (spec/points/journal.md, \"Public totals are views of the latest revisions, with penalties bounded by the month's credit\")", () => {
    const earlier = { occurredAt: "2026-11-09T00:00:00-not-a-date", amount: 10 };
    const later = { occurredAt: "2026-11-10T00:00:00-not-a-date", amount: 20 };
    expect(compareDatedAwards(later, earlier)).toBeLessThan(0);
    expect(compareDatedAwards(earlier, later)).toBeGreaterThan(0);
    expect([earlier, later].sort(compareDatedAwards).map((a) => a.amount)).toEqual([20, 10]);
    const plain = { occurredAt: "2026-11-10T00:00:00Z", amount: 30 };
    const fractional = { occurredAt: "2026-11-10T00:00:00.000Z", amount: 40 };
    expect([plain, fractional].sort(compareDatedAwards).map((a) => a.amount)).toEqual([30, 40]);
  });
});
