// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { standingSubject } from "../src/screens/fee/record.ts";

const item = `0x${"a".repeat(64)}`;

describe("standing deposit subject recording spelling", () => {
  it("recognises a padded subject the same as an ordinary one", () => {
    expect(standingSubject(" 12345 ", ` 0x${"A".repeat(64)} `)).toEqual(standingSubject("12345", item));
    expect(standingSubject("12345", item)).toBeDefined();
  });

  it("still recognises no subject when the item is not a hash", () => {
    expect(standingSubject(" 12345 ", " not-a-hash ")).toBeUndefined();
  });
});
