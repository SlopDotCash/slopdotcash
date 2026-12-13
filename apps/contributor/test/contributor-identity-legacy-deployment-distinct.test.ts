import { Schema } from "effect";
import { expect, it } from "vitest";
import { IDENTITY_RECORD, IdentityRecord } from "../src/client/identity/record.schema.ts";

it('reads the published identity record (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  expect(Schema.is(IdentityRecord)(IDENTITY_RECORD)).toBe(true);
});

it('refuses an identity whose legacy deployment commit is its activation commit (spec/contributor/workflow.md, "The attribution marker uses the published identity record, refuses placeholder identity and keeps legacy markers readable")', () => {
  const same = IDENTITY_RECORD.activationCode.commit;
  expect(Schema.is(IdentityRecord)({ ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, deploymentCommit: same } })).toBe(false);
});
