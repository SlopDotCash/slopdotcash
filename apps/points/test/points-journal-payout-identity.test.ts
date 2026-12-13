import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const payout = {
  key: "a".repeat(64),
  actor: { id: "U_42", login: "octocat" },
  projectId: "eliza",
  category: "payout-received",
  amount: 25,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "payout:2026-11:U_42",
  sourceUrl: "https://slop.cash/cycles/eliza/2026-11",
  workUnitId: "payout:2026-11:U_42",
  provisional: false,
};

it('reads a journal payout award naming its cycle and recipient (spec/points/journal.md, "Payout recognition is appended once per recipient, project and cycle")', () => {
  expect(Schema.is(Award)(payout)).toBe(true);
  expect(Schema.is(Award)({ ...payout, amount: 0 })).toBe(true);
  expect(Schema.is(Award)({ ...payout, category: "merged-pull-request", amount: 30 })).toBe(true);
});

it('refuses a journal payout award whose identity does not reconcile (spec/points/journal.md, "Payout recognition is appended once per recipient, project and cycle")', () => {
  expect(Schema.is(Award)({ ...payout, amount: 5 })).toBe(false);
  expect(Schema.is(Award)({ ...payout, sourceId: "payout:2026-13:U_42", workUnitId: "payout:2026-13:U_42", sourceUrl: "https://slop.cash/cycles/eliza/2026-13" })).toBe(false);
  expect(Schema.is(Award)({ ...payout, sourceId: "payout:2026-11:U_99", workUnitId: "payout:2026-11:U_99" })).toBe(false);
  expect(Schema.is(Award)({ ...payout, workUnitId: "wu_42" })).toBe(false);
  expect(Schema.is(Award)({ ...payout, sourceUrl: "https://github.com/elizaOS/eliza/pull/42" })).toBe(false);
  expect(Schema.is(Award)({ ...payout, sourceId: "PAY_42", workUnitId: "PAY_42" })).toBe(false);
});
