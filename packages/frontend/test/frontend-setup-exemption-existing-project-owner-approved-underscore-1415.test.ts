import { describe, expect, it } from "vitest";
import { checksAgain, scanExemption } from "../src/screens/setup/status/checks.ts";

const scan = (exemptionKind: string | undefined) => ({ exempt: true, exemptionKind }) as never;

describe("a setup exemption recorded with underscores", () => {
  it("still labels the exemption", () => {
    expect(scanExemption(scan("existing_project"))).toBe("Exempt");
    expect(scanExemption(scan("owner_approved_admission"))).toBe("Owner-approved exemption");
    expect(scanExemption(scan("existing-project"))).toBe("Exempt");
    expect(scanExemption(scan(undefined))).toBe("Exempt");
    expect(scanExemption(scan("mystery_kind"))).toBeUndefined();
    expect(scanExemption({ exempt: false, exemptionKind: "existing_project" } as never)).toBeUndefined();
  });
  it("still reads a finished next action as finished", () => {
    expect(checksAgain({ kind: "complete-skill-fields" } as never)).toBe(false);
    expect(checksAgain({ kind: "complete_skill_fields" } as never)).toBe(false);
    expect(checksAgain({ kind: "funding" } as never)).toBe(true);
  });
});
