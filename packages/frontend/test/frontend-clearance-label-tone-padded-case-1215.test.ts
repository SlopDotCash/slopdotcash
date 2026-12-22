// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceLabel, clearanceTone } from "../src/screens/admin/vetting.ts";

const clearance = (state: string, basis: string) => ({ state, repositories: [{ basis }] }) as never;

describe("clearance recording spelling", () => {
  it("reads a padded or capitalised clearance the same as an ordinary one", () => {
    expect(clearanceLabel(clearance(" Cleared ", " Admission scan "))).toBe(clearanceLabel(clearance("cleared", "Admission scan")));
    expect(clearanceLabel(clearance("cleared", "Admission scan"))).toBe("Admitted");
    expect(clearanceTone(clearance(" Cleared ", "Admission scan"))).toBe("Positive");
    expect(clearanceTone(clearance(" BANNED ", "Admission scan"))).toBe("Negative");
    expect(clearanceLabel(clearance(" Banned ", "Admission scan"))).toBe("Banned");
  });

  it("still reads an unknown state as itself and no clearance as no vetting record", () => {
    expect(clearanceLabel(clearance(" Weird ", "Admission scan"))).toBe("Weird");
    expect(clearanceTone(clearance(" Weird ", "Admission scan"))).toBe("Caution");
    expect(clearanceLabel(null)).toBe("No vetting record");
  });
});
