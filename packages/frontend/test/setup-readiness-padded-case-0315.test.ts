// spec/ui/status.md, "Setup checks never look ready unless they are"
import { describe, expect, it } from "vitest";
import { authorityReadiness, checksAgain, installationReadiness, scanExemption, scanReadiness } from "../src/screens/setup/status/checks.ts";

describe("setup check recording spelling", () => {
  it("reads padded checks the same as ordinary ones", () => {
    expect(authorityReadiness({ state: " Verified " } as never)).toBe("SetupReady");
    expect(authorityReadiness({ state: "denied" } as never)).toBe("SetupRefused");
    expect(installationReadiness({ state: " INSTALLED " } as never)).toBe("SetupReady");
    expect(scanReadiness({ state: " Cleared " } as never)).toBe("SetupReady");
    expect(scanReadiness({ state: " Banned " } as never)).toBe("SetupRefused");
    expect(scanExemption({ exempt: true, exemptionKind: " Owner-Approved-Admission " } as never)).toBe("Owner-approved exemption");
  });

  it("still refuses to look ready for an unknown state and stops at a finished action", () => {
    expect(scanReadiness({ state: "mystery" } as never)).toBe("SetupUnavailable");
    expect(checksAgain({ kind: " None " } as never)).toBe(false);
    expect(checksAgain({ kind: "install" } as never)).toBe(true);
  });
});
