import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const awardWithLogin = (login: string) => ({
  key: "a".repeat(64),
  actor: { id: "U_42", login },
  projectId: "slopdotcash",
  category: "merged-pull-request",
  amount: 30,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "PR_42",
  sourceUrl: "https://github.com/SlopDotCash/slopdotcash/pull/42",
  workUnitId: "work-42",
  provisional: false,
});

it('reads a journal award naming a GitHub login (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardWithLogin("demo-42"))).toBe(true);
  expect(Schema.is(Award)(awardWithLogin("a".repeat(39)))).toBe(true);
});

it('refuses a journal award whose actor login is not a GitHub login (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const login of ["demo-", "de--mo", "a".repeat(40)]) {
    expect(Schema.is(Award)(awardWithLogin(login))).toBe(false);
  }
});
