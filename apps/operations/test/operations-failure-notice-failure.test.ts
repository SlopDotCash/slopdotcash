import { Schema } from "effect";
import { expect, it } from "vitest";
import { SlopbotFailureNotice } from "../src/notifications/contracts.schema.vibe";

const noticeOf = (overrides: Record<string, unknown>) => ({
  callId: 42,
  model: "surplus-model",
  kind: "request-failed",
  occurredAt: "2026-12-13T00:00:00.000Z",
  failure: "provider call failed",
  ...overrides,
});

it('reads a slopbot failure notice naming its failure (spec/slopbot/spendAlerts.md, "A failed call notice is claimed before it is sent")', () => {
  expect(Schema.is(SlopbotFailureNotice)(noticeOf({}))).toBe(true);
});

it('refuses a slopbot failure notice naming no failure (spec/slopbot/spendAlerts.md, "A failed call notice is claimed before it is sent")', () => {
  const { failure: _failure, ...withoutFailure } = noticeOf({});
  expect(Schema.is(SlopbotFailureNotice)(withoutFailure)).toBe(false);
});
