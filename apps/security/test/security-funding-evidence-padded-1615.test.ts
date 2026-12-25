import { describe, expect, it } from "vitest";
import { fundingEvidence } from "../src/program/manifest.ts";

describe("security funding evidence spelling reading", () => {
  it("reads a padded project id and snapshot time as themselves", () => {
    expect(fundingEvidence("proj", "2026-12-25T00:00:00.000Z")).toEqual({
      state: "verified-available",
      evidence: "Finalized bounty vault balance for proj at 2026-12-25T00:00:00.000Z",
      verifiedAt: "2026-12-25T00:00:00.000Z",
    });
    expect(fundingEvidence(" proj ", " 2026-12-25T00:00:00.000Z ")).toEqual({
      state: "verified-available",
      evidence: "Finalized bounty vault balance for proj at 2026-12-25T00:00:00.000Z",
      verifiedAt: "2026-12-25T00:00:00.000Z",
    });
  });
});
