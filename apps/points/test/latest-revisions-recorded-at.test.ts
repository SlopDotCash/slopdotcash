// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { expect, test } from "vitest";
import { latestRevisions } from "../src/kernels/acceptedWork.ts";
import type { Revision } from "../src/kernels/records/canonical.ts";

function revision(key: string, recordedAt: string, amount: number, id = `${key}-${amount}`): Revision {
  return {
    id,
    previous: null,
    recordedAt,
    sourceDigest: "0".repeat(64),
    sourceRule: "slop-score-v2",
    award: {
      key,
      actor: { id: "actor-1", login: "alice" },
      projectId: "eliza",
      category: "merged-pull-request",
      amount,
      occurredAt: "2026-10-15T00:00:00.000Z",
      sourceId: `PR_${key}`,
      sourceUrl: "",
      workUnitId: `wu_${key}`,
      provisional: true,
    },
  };
}

const older = "2026-11-10T00:00:00.000Z";
const newer = "2026-11-11T00:00:00.000Z";

test("the latest revision is the newest recorded, not the last listed", () => {
  const latest = latestRevisions([
    revision("award-a", newer, 10),
    revision("award-a", older, 99),
  ]);
  expect(latest).toHaveLength(1);
  expect(latest[0]?.award.amount).toBe(10);
  expect(latest[0]?.recordedAt).toBe(newer);
});

test("revisions listed in recorded order still resolve to the newest", () => {
  const latest = latestRevisions([
    revision("award-a", older, 99),
    revision("award-a", newer, 10),
  ]);
  expect(latest[0]?.award.amount).toBe(10);
});

test("equal recorded times keep the last listed revision", () => {
  const latest = latestRevisions([
    revision("award-a", newer, 90),
    revision("award-a", newer, 40),
  ]);
  expect(latest[0]?.award.amount).toBe(40);
});

test("an unreadable recorded time never beats a readable one", () => {
  const staleLast = latestRevisions([
    revision("award-a", newer, 10),
    revision("award-a", "not-a-time", 99),
  ]);
  expect(staleLast[0]?.award.amount).toBe(10);

  const readableLast = latestRevisions([
    revision("award-a", "not-a-time", 99),
    revision("award-a", older, 10),
  ]);
  expect(readableLast[0]?.award.amount).toBe(10);
});

test("other keys are kept once each beside the resolved revision", () => {
  const latest = latestRevisions([
    revision("award-a", newer, 10),
    revision("award-b", older, 30),
    revision("award-a", older, 99),
  ]);
  expect(latest.map((row) => [row.award.key, row.award.amount])).toEqual([
    ["award-a", 10],
    ["award-b", 30],
  ]);
});
