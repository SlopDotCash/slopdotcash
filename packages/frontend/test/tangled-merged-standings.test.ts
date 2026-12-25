// spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"; spec/points/tangledAwards.md, "A ticket is prepared only when its head landed, its author is linked, its record was captured and its file was admitted"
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
const external = async (sourceUrl: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sourceUrl));
  const hex = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { sourceId: `external-${hex}`, sourceUrl };
};
const tangled = (key: string, login: string, points: number, number: number, extra: Partial<JournalRow["award"]>) =>
  row(key, login, "evaluated-contribution", points * 30, { sourceUrl: ticket(charterDid, number), ...extra });
const merged = (revisions: ReadonlyArray<JournalRow>, projectId = "charter") =>
  standingRows(standingHistory({ generatedAt: at, revisions }, projectId), "month", Date.parse(at), "merged").map((entry) => [entry.actor.login, entry.points]);
const points = (revisions: ReadonlyArray<JournalRow>) =>
  standingRows(standingHistory({ generatedAt: at, revisions }, "charter"), "month", Date.parse(at)).map((entry) => [entry.actor.login, entry.points]);

describe("tangled merged standings", () => {
  it("lists the approved Tangled merges of the month and preserves the points used for funded shares", () => {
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
      ["safwaankira", 90],
      ["Rebornevo", 60],
    ]);
  });

  it("counts a re-recorded Tangled award once and drops a withdrawn one", async () => {
    const award = tangled("award_tangled_charter_2", "safwaankira", 3, 2, await external(ticket(charterDid, 2)));
    expect(merged([award, { ...award, award: { ...award.award, key: "award_tangled_charter_2_again" } }])).toEqual([["safwaankira", 1]]);
    expect(merged([award, { ...award, recordedAt: "2026-12-22T00:00:00.000Z", award: { ...award.award, amount: 0 } }])).toEqual([]);
  });

  it("counts one merge for a joint unit and excludes an ordinary evaluation", async () => {
    const workUnitId = "joint";
    const first = tangled("one", "alice", 1, 2, { ...await external(ticket(charterDid, 2)), workUnitId });
    const second = tangled("two", "alice", 3, 3, { ...await external(ticket(charterDid, 3)), workUnitId });
    const post = row("post", "bob", "evaluated-contribution", 30, await external("https://example.org/post"));
    expect(merged([first, second, post])).toEqual([["alice", 1]]);
  });

  it("matches the ticket repository to the selected project in both directions", async () => {
    const charter = await external(ticket(charterDid, 7));
    const slop = await external(ticket(slopDid, 7));
    for (const projectId of ["charter", "slopdotcash"]) {
      const rows = [
        tangled("c", "alice", 1, 7, { ...charter, projectId }),
        tangled("s", "bob", 1, 7, { ...slop, projectId }),
      ];
      expect(merged(rows, projectId)).toEqual([[projectId === "charter" ? "alice" : "bob", 1]]);
    }
  });

  it("rejects a ticket with a different source identity or an ambiguous record URL", async () => {
    const record = ticket(charterDid, 2);
    const other = await external(ticket(charterDid, 3));
    const duplicate = await external(`${record}&uri=extra`);
    const extra = await external(`${record}&x=1`);
    expect(merged([
      tangled("substituted", "alice", 1, 2, { sourceId: other.sourceId }),
      tangled("duplicate", "bob", 1, 2, duplicate),
      tangled("extra", "carol", 1, 2, extra),
    ])).toEqual([]);
  });

  it("drops a Tangled ticket whose recorded award identity names another ticket", async () => {
    const award = tangled("k-decided", "decided", 3, 2, await external(ticket(charterDid, 2)));
    expect(merged([{ ...award, decision: { sourceId: "award_tangled_charter_2" } }])).toEqual([["decided", 1]]);
    expect(merged([{ ...award, decision: { sourceId: "award_tangled_charter_9" } }])).toEqual([]);
  });

  it("leaves other evaluated work and other Tangled repositories out of the merged list", async () => {
    expect(
      merged([
        row("k-post", "poster", "evaluated-contribution", 90, { sourceId: "external-post", sourceUrl: "https://x.com/example/status/1" }),
        row("k-review", "reviewer", "evaluated-contribution", 90, { sourceId: "external-review", sourceUrl: "https://github.com/drew-dot-com/charter/pull/9#pullrequestreview-9" }),
        row("k-other", "outsider", "evaluated-contribution", 90, await external(ticket("did:plc:aaaaaaaaaaaaaaaaaaaaaaaa", 2))),
        row("k-github", "ghdev", "merged-pull-request", 30, { sourceId: "PR_1", sourceUrl: "https://github.com/drew-dot-com/charter/pull/1" }),
      ]),
    ).toEqual([["ghdev", 1]]);
  });
});
