// spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import { describe, expect, it } from "vitest";
import { IDENTITY_RECORD, validateIdentityRecord } from "../src/client/identity/record.schema.ts";

describe("validateIdentityRecord", () => {
  it("accepts the pinned record, including with keys in a different order", () => {
    expect(validateIdentityRecord(IDENTITY_RECORD).kind).toBe("valid");
    const reordered = Object.fromEntries(Object.entries(IDENTITY_RECORD).reverse());
    expect(validateIdentityRecord(reordered).kind).toBe("valid");
    const identifiersReordered = {
      ...IDENTITY_RECORD,
      identifiers: Object.fromEntries(Object.entries(IDENTITY_RECORD.identifiers).reverse()),
    };
    expect(validateIdentityRecord(identifiersReordered).kind).toBe("valid");
  });

  it("refuses shape-valid records with substituted activation or snapshot history", () => {
    const forged = [
      { ...IDENTITY_RECORD, activatedAt: "2099-01-01T00:00:00.000Z" },
      { ...IDENTITY_RECORD, activationCode: { ...IDENTITY_RECORD.activationCode, commit: "f".repeat(40) } },
      { ...IDENTITY_RECORD, activationCode: { ...IDENTITY_RECORD.activationCode, tree: "f".repeat(40) } },
      { ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, sha256: "f".repeat(64) } },
      { ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, deploymentCommit: "f".repeat(40) } },
      { ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, generatedAt: "2099-01-01T00:00:00.000Z" } },
      { ...IDENTITY_RECORD, legacySnapshot: { ...IDENTITY_RECORD.legacySnapshot, sourceCutoff: "2099-01-01T00:00:00.000Z" } },
    ];
    for (const record of forged) {
      expect(validateIdentityRecord(record).kind).toBe("invalid");
    }
  });
});
