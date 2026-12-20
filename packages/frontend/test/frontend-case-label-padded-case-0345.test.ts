// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { receiptPresentation, severityPresentation } from "../src/screens/security/cases/labels.ts";

describe("security case state recorded padded or in another case", () => {
  it("keeps its label and tone", () => {
    expect(receiptPresentation(" Confirmed ")).toEqual(receiptPresentation("confirmed"));
    expect(receiptPresentation("NEEDS-INFORMATION").label).toBe("Info needed");
    expect(severityPresentation(" Critical ").tone).toBe(severityPresentation("critical").tone);
  });

  it("falls back for an unknown state", () => {
    expect(receiptPresentation("unknown-state").label).toBe("unknown-state");
  });
});
