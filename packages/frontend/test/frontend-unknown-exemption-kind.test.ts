import { describe, expect, it } from "vitest";
import { scanExemption } from "../src/screens/setup/status/checks.ts";
describe("unknown exemption kind", () => {
  it("an exempt scan with an unknown kind still names its exemption", () => {
    expect(scanExemption({ exempt: true, exemptionKind: "future-kind" } as never)).toBe("Exempt");
    expect(scanExemption({ exempt: true, exemptionKind: "owner-approved-admission" } as never)).toBe("Owner-approved exemption");
    expect(scanExemption({ exempt: false } as never)).toBeUndefined();
  });
});
