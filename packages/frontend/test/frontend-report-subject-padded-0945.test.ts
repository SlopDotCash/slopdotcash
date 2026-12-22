// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { reportSubject } from "../src/screens/fee/record.ts";

describe("report subject recording spelling", () => {
  it("recognises a padded subject the same as an ordinary one", () => {
    expect(reportSubject(" sc_abcdefgh ")).toEqual(reportSubject("sc_abcdefgh"));
    expect(reportSubject("sc_abcdefgh")).toBeDefined();
  });

  it("still recognises no subject for an id without the case prefix", () => {
    expect(reportSubject(" abcdefgh ")).toBeUndefined();
  });
});
