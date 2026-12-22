// spec/ui/status.md, "Setup checks never look ready unless they are"
import { describe, expect, it } from "vitest";
import { authorityReadiness, checksAgain, fundingAmount, installationReadiness, scanExemption, scanReadiness } from "../src/screens/setup/status/checks.ts";

describe("setup check recording spelling", () => {
  it("reads a padded check the same as an ordinary one", () => {
    expect(authorityReadiness({ state: " Verified " } as never)).toBe("SetupReady");
    expect(authorityReadiness({ state: "DENIED" } as never)).toBe("SetupRefused");
    expect(installationReadiness({ state: " Installed " } as never)).toBe("SetupReady");
    expect(installationReadiness({ state: " Missing " } as never)).toBe("SetupMissing");
    expect(scanReadiness({ state: " Cleared " } as never)).toBe("SetupReady");
    expect(scanReadiness({ state: " Queued " } as never)).toBe("SetupChecking");
    expect(scanReadiness({ state: " Banned " } as never)).toBe("SetupRefused");
    expect(scanExemption({ exempt: true, exemptionKind: " Owner-Approved-Admission " } as never)).toBe("Owner-approved exemption");
    expect(scanExemption({ exempt: true, exemptionKind: " weird " } as never)).toBeUndefined();
    expect(checksAgain({ kind: " None " } as never)).toBe(false);
    expect(checksAgain({ kind: " Complete_Skill_Fields " } as never)).toBe(false);
    expect(checksAgain({ kind: " verify " } as never)).toBe(true);
  });

  it("names a padded funding amount the same as an ordinary one", () => {
    expect(fundingAmount(" 1000000 ", 6, " USDC ", " base ")).toBe(fundingAmount("1000000", 6, "USDC", "base"));
    expect(fundingAmount("1000000", 6, "usdc", "BASE")).toBe(fundingAmount("1000000", 6, "USDC", "base"));
    expect(fundingAmount("1000000", 6, "USDC", "base")).toContain("1");
    expect(fundingAmount(" 1000000 ", 6, " TOK ", " base ")).toBe(fundingAmount("1000000", 6, "TOK", "base"));
  });
});
