// spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import { describe, expect, it } from "vitest";
import { IDENTITY_RECORD, validateIdentityRecord } from "../src/client/identity/record.schema.ts";

const reversed = (value: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).reverse());

describe("identity record validation", () => {
  it("accepts the same identifiers written with keys in another order", () => {
    const identifiers = Object.fromEntries(
      Object.entries(IDENTITY_RECORD.identifiers)
        .reverse()
        .map(([key, entry]) => [key, reversed(entry as Record<string, unknown>)]),
    );
    const record = { ...IDENTITY_RECORD, identifiers };
    expect(validateIdentityRecord(record).kind).toBe("valid");
    expect(validateIdentityRecord(IDENTITY_RECORD).kind).toBe("valid");
  });

  it("still refuses a record whose identifiers differ", () => {
    const record = {
      ...IDENTITY_RECORD,
      identifiers: { ...IDENTITY_RECORD.identifiers, localRunState: { legacy: "gitarmy", slop: "other" } },
    };
    expect(validateIdentityRecord(record).kind).toBe("invalid");
  });
});
