// spec/points/journal.md, "One current accepted unit is credited once with its whole value"
import { expect, test } from "vitest";
import { sameAward } from "../src/journal/rows.vibe";

test('an award whose actor login changed only in case is the same award (spec/points/journal.md, "One current accepted unit is credited once with its whole value")', () => {
  const award = { key: "k1", actor: { id: "U_1", login: "Alice" }, projectId: "p1", category: "merged-pull-request", amount: 10, occurredAt: "2026-12-01T00:00:00.000Z", sourceId: "s1", sourceUrl: "https://github.com/o/r/pull/1", workUnitId: "w1", provisional: false };
  expect(sameAward(award, { ...award, actor: { id: "U_1", login: "alice" } })).toBe(true);
  expect(sameAward(award, { ...award, actor: { id: "U_2", login: "alice" } })).toBe(false);
  expect(sameAward(award, { ...award, amount: 11 })).toBe(false);
});
