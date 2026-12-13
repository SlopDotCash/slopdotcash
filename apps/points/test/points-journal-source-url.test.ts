import { Schema } from "effect";
import { expect, it } from "vitest";
import { Award } from "../src/kernels/records/records.schema.ts";

const awardWithSourceUrl = (sourceUrl: string) => ({
  key: "a".repeat(64),
  actor: { id: "U_42", login: "demo-42" },
  projectId: "slopdotcash",
  category: "merged-pull-request",
  amount: 30,
  occurredAt: "2026-12-01T00:00:00.000Z",
  sourceId: "PR_42",
  sourceUrl,
  workUnitId: "work-42",
  provisional: false,
});

it('reads a journal award naming its https source (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  expect(Schema.is(Award)(awardWithSourceUrl("https://github.com/SlopDotCash/slopdotcash/pull/42"))).toBe(true);
  expect(Schema.is(Award)(awardWithSourceUrl("https://github.com./SlopDotCash/slopdotcash/pull/42"))).toBe(true);
  expect(Schema.is(Award)(awardWithSourceUrl("https://[::1]/pull/42"))).toBe(true);
});

it('refuses a journal award source that is not a plain https address (spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision")', () => {
  for (const sourceUrl of [
    "https://user:pass@github.com/SlopDotCash/slopdotcash/pull/42",
    "https://.example.com/pull/42",
    "https://example..com/pull/42",
    "https://exa mple.com/pull/42",
    "https://github.com\\SlopDotCash/slopdotcash/pull/42",
    "http://github.com/SlopDotCash/slopdotcash/pull/42",
    "https://exa_mple.com/pull/42",
    "https://%67ithub.com/SlopDotCash/slopdotcash/pull/42",
    "\u0001https://github.com/SlopDotCash/slopdotcash/pull/42",
    "https://github.com/SlopDotCash/slopdotcash/pull/42\u0001",
    "https://github.com/SlopDotCash/slopdotcash/pull/42\u007f",
  ]) {
    expect(Schema.is(Award)(awardWithSourceUrl(sourceUrl))).toBe(false);
  }
});
