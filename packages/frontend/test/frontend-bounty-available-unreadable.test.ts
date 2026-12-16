// spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { describe, expect, it } from "vitest";
import { available } from "../src/screens/funding/awards/BountyFunds.tsx";
describe("bounty available unreadable", () => {
  it("unreadable available bounty funds read as a dash, not zero or a negative", () => {
    expect(available({ availableMinor: "", decimals: 6, currency: "USDC" } as never)).toBe("— USDC");
    expect(available({ availableMinor: "-5", decimals: 6, currency: "USDC" } as never)).toBe("— USDC");
    expect(available({ availableMinor: "0x10", decimals: 6, currency: "USDC" } as never)).toBe("— USDC");
    expect(available({ availableMinor: "5", decimals: -1, currency: "USDC" } as never)).toBe("— USDC");
  });
  it("whole available funds still read", () => {
    expect(available({ availableMinor: "5", decimals: 0, currency: "USDC" } as never)).toBe("5 USDC");
    expect(available({ availableMinor: "0", decimals: 6, currency: "USDC" } as never)).toContain("USDC");
  });
});
