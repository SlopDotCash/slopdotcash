// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { reportCase } from "../src/screens/fee/record.ts";

describe("report case recording spelling", () => {
  it("names the same case for a padded id as for an ordinary one", () => {
    expect(reportCase(" sc_abcdefgh ")).toEqual(reportCase("sc_abcdefgh"));
    expect(reportCase("sc_abcdefgh")).toBeDefined();
  });

  it("still names no case for an id without the case prefix", () => {
    expect(reportCase(" abcdefgh ")).toBeUndefined();
  });
});
