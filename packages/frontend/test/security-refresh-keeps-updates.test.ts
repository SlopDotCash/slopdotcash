// spec/frontend/reportDetails.md, "An individual mount or close changes only its own submission"
import { describe, expect, it } from "vitest";
import { submissions } from "../src/screens/security/program/fixtures.ts";
import { updatesSinceRefresh } from "../src/screens/security/program/summary.ts";

describe("security submissions refresh", () => {
  it("keeps an update that landed after the refresh started and drops older ones", () => {
    const older = submissions.received;
    const landedDuringRefresh = submissions.reviewing;
    const snapshot = new Map([[older.id, older]]);
    const prior = new Map([
      [older.id, older],
      [landedDuringRefresh.id, landedDuringRefresh],
    ]);
    expect([...updatesSinceRefresh(snapshot, prior, true).values()]).toEqual([landedDuringRefresh]);
  });

  it("keeps a newer view of a submission that was already updated before the refresh", () => {
    const before = submissions.received;
    const after = { ...before, state: "uncertain" as const };
    const snapshot = new Map([[before.id, before]]);
    const prior = new Map([[after.id, after]]);
    expect([...updatesSinceRefresh(snapshot, prior, true).values()]).toEqual([after]);
  });

  it("keeps every update when the refresh failed", () => {
    const before = submissions.received;
    const snapshot = new Map([[before.id, before]]);
    const prior = new Map([[before.id, before]]);
    expect([...updatesSinceRefresh(snapshot, prior, false).values()]).toEqual([before]);
  });
});
