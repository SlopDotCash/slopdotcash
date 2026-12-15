// spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import { describe, expect, it } from "vitest";
import { IDENTITY_RECORD, validateIdentityRecord } from "../src/client/identity/record.schema.ts";
describe("identity record key order", () => {
  it("the same identifiers in another key order are the same record", () => {
    const identifiers = Object.fromEntries(Object.entries(IDENTITY_RECORD.identifiers).reverse());
    expect(validateIdentityRecord({ ...IDENTITY_RECORD, identifiers }).kind).toBe("valid");
  });
  it("the exact record is valid and a changed identifier is not", () => {
    expect(validateIdentityRecord(IDENTITY_RECORD).kind).toBe("valid");
    const identifiers = { ...IDENTITY_RECORD.identifiers, localRunState: { legacy: "gitarmy", slop: "other" } };
    expect(validateIdentityRecord({ ...IDENTITY_RECORD, identifiers }).kind).toBe("invalid");
  });
});
