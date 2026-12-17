import { describe, expect, it } from "vitest";
import { knownDistinctArchiveLocation } from "../src/corrections/reviewed/replay/archiveKnownContexts.ts";
describe("cased archive location", () => {
  it("a cased archive location digest still names the known location", () => {
    const digest = "a855a70df64cea4d7f3cd5f10257865920b5055cbe2c0768b318701ce89dbde0";
    expect(knownDistinctArchiveLocation(digest.toUpperCase())).toBe(true);
    expect(knownDistinctArchiveLocation(` ${digest} `)).toBe(true);
    expect(knownDistinctArchiveLocation("0".repeat(64))).toBe(false);
  });
});
