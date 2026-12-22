// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor amount recording spelling", () => {
  it("shows a padded sponsor amount the same as an ordinary one", () => {
    expect(formatMinorAsset(" 1500000 ", " USDC ")).toBe(formatMinorAsset("1500000", "USDC"));
    expect(formatMinorInput(" 1500000 ")).toBe(formatMinorInput("1500000"));
    expect(formatMinorInput(" 1500000 ")).not.toBe("");
  });

  it("still shows an ordinary sponsor amount as before", () => {
    expect(formatMinorAsset("1500000", "USDC")).toContain("USDC");
    expect(formatMinorAsset("not-an-amount", "USDC")).toBe("not-an-amount USDC");
    expect(formatMinorInput("not-an-amount")).toBe("");
  });
});
