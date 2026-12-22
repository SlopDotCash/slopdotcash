// spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"; spec/points/tangledAwards.md, "The contribution time is when the head reached the target branch"
import { describe, expect, it } from "vitest";
import { type JournalRow, standingHistory, standingRows } from "../src/screens/points/standings.ts";

const at = "2026-12-21T17:44:01.000Z";
const charterDid = "did:plc:g4d6talndgqrt5rwhbehx3cs";
const slopDid = "did:plc:zanpqzmsxihrkt4m5cjocoxy";
const ticket = (did: string, number: number) => `https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=at:%2F%2F${did}%2Forg.tangled.track.ticket%2F${number}`;
const row = (key: string, login: string, category: string, amount: number, extra: Partial<JournalRow["award"]> = {}): JournalRow => ({
  recordedAt: at,
  award: { key, actor: { id: `U_${login}`, login }, projectId: "charter", category, amount, occurredAt: at, ...extra },
});
const tangled = (key: string, login: string, amount: number, number: number, extra: Partial<JournalRow["award"]> = {}) =>
  row(key, login, "evaluated-contribution", amount, { sourceId: `external-${key}`, sourceUrl: ticket(charterDid, number), ...extra });
const merged = (revisions: ReadonlyArray<JournalRow>) =>
  standingRows(standingHistory({ generatedAt: at, revisions }, "charter"), "month", Date.parse(at), "merged").map((entry) => [entry.actor.login, entry.points]);
const points = (revisions: ReadonlyArray<JournalRow>) =>
  standingRows(standingHistory({ generatedAt: at, revisions }, "charter"), "month", Date.parse(at)).map((entry) => [entry.actor.login, entry.points]);

describe("tangled merged standings", () => {
  it("lists the approved Tangled merges of the month and leaves funded shares unchanged", () => {
    const revisions = [
      tangled("award_tangled_charter_2", "safwaankira", 3, 2, { sourceId: "external-044214c9aff6735e7b3cdfa38a24ce27d7bcc3d0988a855af2e9e75e648654a4" }),
      tangled("award_tangled_charter_3", "Rebornevo", 1, 3, { sourceId: "external-6e65587177505079658d790df07ca3a9055ec77bf8709c5ee8506d2cde03ac36" }),
      tangled("award_tangled_charter_5", "Rebornevo", 1, 5, { sourceId: "external-43378151d97f3a0aaa9525235e09ffbb632154137d114bc1d21053f90fca903b", occurredAt: "2026-12-21T17:44:02.000Z" }),
    ];
    expect(merged(revisions)).toEqual([
      ["Rebornevo", 2],
      ["safwaankira", 1],
    ]);
    expect(points(revisions)).toEqual([
      ["safwaankira", 3],
      ["Rebornevo", 2],
    ]);
  });

  it("counts a re-recorded Tangled award once and drops a withdrawn one", () => {
    const award = tangled("award_tangled_charter_2", "safwaankira", 3, 2);
    expect(merged([award, { ...award, award: { ...award.award, key: "award_tangled_charter_2_again" } }])).toEqual([["safwaankira", 1]]);
    expect(merged([award, { ...award, recordedAt: "2026-12-22T00:00:00.000Z", award: { ...award.award, amount: 0 } }])).toEqual([]);
  });

  it("leaves other evaluated work and other Tangled repositories out of the merged list", () => {
    expect(
      merged([
        row("k-post", "poster", "evaluated-contribution", 3, { sourceId: "external-post", sourceUrl: "https://x.com/example/status/1" }),
        row("k-review", "reviewer", "evaluated-contribution", 3, { sourceId: "external-review", sourceUrl: "https://github.com/drew-dot-com/charter/pull/9#pullrequestreview-9" }),
        row("k-other", "outsider", "evaluated-contribution", 3, { sourceId: "external-other", sourceUrl: ticket("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa", 2) }),
        row("k-wrong-project", "misfiled", "evaluated-contribution", 3, { projectId: "slopdotcash", sourceId: "external-wrong", sourceUrl: ticket(charterDid, 7) }),
        row("k-github", "ghdev", "merged-pull-request", 30, { sourceId: "PR_1", sourceUrl: "https://github.com/drew-dot-com/charter/pull/1" }),
      ]),
    ).toEqual([["ghdev", 1]]);
  });

  it("lists a Tangled merge on Slop's own copy and rejects smuggled ticket parameters", () => {
    const slop = row("k-slop", "slopdev", "evaluated-contribution", 1, { projectId: "slopdotcash", sourceId: "external-slop", sourceUrl: ticket(slopDid, 1) });
    expect(standingRows(standingHistory({ generatedAt: at, revisions: [slop] }, "slopdotcash"), "month", Date.parse(at), "merged").map((entry) => [entry.actor.login, entry.points])).toEqual([["slopdev", 1]]);
    const uri = `at:%2F%2F${charterDid}%2Forg.tangled.track.ticket%2F2`;
    expect(
      merged([
        row("k-duplicate", "dupe", "evaluated-contribution", 3, { sourceId: "external-dupe", sourceUrl: `https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=${uri}&uri=${uri}` }),
        row("k-extra", "extra", "evaluated-contribution", 3, { sourceId: "external-extra", sourceUrl: `https://api.tangled.org/xrpc/org.tangled.track.getTicket?uri=${uri}&x=1` }),
      ]),
    ).toEqual([]);
  });

  it("drops a Tangled ticket whose recorded award identity names another ticket", () => {
    const award = tangled("k-decided", "decided", 3, 2);
    expect(merged([{ ...award, decision: { sourceId: "award_tangled_charter_2" } }])).toEqual([["decided", 1]]);
    expect(merged([{ ...award, decision: { sourceId: "award_tangled_charter_9" } }])).toEqual([]);
  });
});
