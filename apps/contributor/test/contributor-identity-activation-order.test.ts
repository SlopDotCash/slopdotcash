import { Schema } from "effect";
import { expect, it } from "vitest";
import { IDENTITY_RECORD, IdentityRecord } from "../src/client/identity/record.schema.ts";

it('reads the published identity record (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  expect(Schema.is(IdentityRecord)(IDENTITY_RECORD)).toBe(true);
});

it('refuses an identity activated before its legacy snapshot (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  expect(Schema.is(IdentityRecord)({ ...IDENTITY_RECORD, activatedAt: "2026-08-13T23:00:00.000Z" })).toBe(false);
});
