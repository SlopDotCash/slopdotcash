// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"; spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"; spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import type { StandingsSummary } from "../../reads/points.vibe";
import type { Shown } from "../home/listing.ts";
import { type JournalRow, type StandingHistory, standingHistory } from "./standings.ts";

export const nowMs = Date.parse("2026-11-17T12:00:00.000Z");

const actors = {
  alice: { id: "U_kgDOAAAD6Q", login: "alice" },
  bob: { id: "U_kgDOAAAD6g", login: "bob" },
  carol: { id: "U_kgDOAAAD6w", login: "carol" },
  dave: { id: "U_kgDOAAAD7A", login: "dave" },
  owner: { id: "MDQ6VXNlcjE4NjMzMjY0", login: "LalaLune" },
};

function row(key: string, actor: { id: string; login: string }, category: string, amount: number, occurredAt: string): JournalRow {
  return { recordedAt: occurredAt, award: { key, actor, projectId: "slop", category, amount, occurredAt } };
}

export const journal = {
  generatedAt: "2026-11-17T00:00:00.000Z",
  collectedThrough: "2026-11-16T14:19:05.000Z",
  revisions: [
    row("o1", actors.owner, "merged-pull-request", 90, "2026-11-04T10:00:00.000Z"),
    row("a1", actors.alice, "merged-pull-request", 30, "2026-11-05T10:00:00.000Z"),
    row("b1", actors.bob, "merged-pull-request", 30, "2026-11-06T10:00:00.000Z"),
    row("b2", actors.bob, "slopbot-penalty", -50, "2026-11-07T10:00:00.000Z"),
    row("c1", actors.carol, "merged-pull-request", 20, "2026-10-02T10:00:00.000Z"),
    row("d1", actors.dave, "resolved-issue", 30, "2026-11-08T10:00:00.000Z"),
  ],
};

export const history: StandingHistory = standingHistory(journal);

export const current = <T>(value: T): Shown<T> => ({ status: "Current", value, onRetry: () => undefined });
export const loading = <T>(): Shown<T> => ({ status: "Loading", value: undefined });
export const failed = <T>(): Shown<T> => ({ status: "Failed", value: undefined, onRetry: () => undefined });
export const stale = <T>(value: T): Shown<T> => ({ status: "Stale", value, onRetry: () => undefined });

export const census: ProfileIndex = {
  schemaVersion: "1",
  startedAt: "2026-10-01T00:00:00.000Z",
  generatedAt: "2026-11-17T00:00:00.000Z",
  repositories: [],
  people: [
    { id: actors.alice.id, login: "alice", avatarUrl: "https://avatars.githubusercontent.com/u/1001?v=4", repositories: [{ repository: "slopdotcash/slop", merged: 4, open: 1, closed: 1 }] },
    { id: actors.carol.id, login: "carol", avatarUrl: "https://avatars.githubusercontent.com/u/1003?v=4", repositories: [{ repository: "slopdotcash/slop", merged: 1, open: 0, closed: 0 }] },
  ],
};

export const people: ReadonlyArray<Person> = [
  { actor: { id: actors.alice.id, login: "alice" }, welcome: 5, socialPoints: 10, x: { id: "44196397", username: "alice_x", verifiedAt: "2026-11-01T00:00:00.000Z" } },
  { actor: { id: "U_kgDOAAAD7Q", login: "erin" }, welcome: 5, socialPoints: 0, x: null },
];

export const stewards: ReadonlyMap<string, ReadonlyArray<string>> = new Map([[actors.alice.id, ["Slop"]]]);

export const summaryNowMs = Date.parse("2026-12-06T22:00:00.000Z");

export const standingsSummary = (collectedThroughMs: number | undefined): StandingsSummary => ({
  contributors: [
    { actor: actors.owner, total: 900 },
    { actor: { id: "U_kgDOAAAD7g", login: "ShawMakesMagic" }, total: 600 },
    { actor: actors.alice, total: 300 },
    { actor: actors.carol, total: 300 },
    { actor: actors.dave, total: 120 },
  ],
  collectedThroughMs,
});
