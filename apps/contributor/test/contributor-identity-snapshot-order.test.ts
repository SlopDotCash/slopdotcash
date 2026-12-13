import { Schema } from "effect";
import { expect, it } from "vitest";
import { IDENTITY_RECORD, IdentityRecord } from "../src/client/identity/record.schema.ts";

const recordOf = (snapshot: Record<string, unknown>) => ({ ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, ...snapshot } });

it('reads the published identity record (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  expect(Schema.is(IdentityRecord)(IDENTITY_RECORD)).toBe(true);
});

it('refuses a legacy snapshot generated before its source (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  expect(Schema.is(IdentityRecord)(recordOf({ generatedAt: "2026-08-13T23:03:00.000Z" }))).toBe(false);
  expect(Schema.is(IdentityRecord)(recordOf({ sourceCutoff: "2026-08-13T23:05:00.000Z" }))).toBe(false);
});
