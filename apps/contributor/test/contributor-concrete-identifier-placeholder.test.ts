// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { concreteIdentifier } from "../src/client/receipts/formats.schema.ts";

const isConcrete = Schema.is(concreteIdentifier(80));

describe("concrete receipt identifiers", () => {
  it("refuses placeholder spellings, not only the exact n/a", () => {
    for (const value of ["n/a", "N/A", "na", "n//a", "n/a/", "none", "None", "unknown", "null", "tbd", "todo", "placeholder", "unspecified", "unavailable", "other"]) {
      expect(isConcrete(value)).toBe(false);
    }
  });

  it("keeps concrete revisions and run ids, including ones containing a placeholder word", () => {
    for (const value of ["rev-1", "policy-2026-12", "srv-01J00000000000000000000000", "none-2026", "unknown-1", "tbd-2"]) {
      expect(isConcrete(value)).toBe(true);
    }
  });
});
