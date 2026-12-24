import { describe, expect, it } from "vitest";
import { caseLabel, receiptPresentation, severityPresentation } from "../src/screens/security/cases/labels.ts";

describe("security case states in capitals or with underscores", () => {
  it("still names the label and tone of the state", () => {
    expect(severityPresentation("HIGH").tone).toBe("Negative");
    expect(severityPresentation("high").tone).toBe("Negative");
    expect(receiptPresentation("Needs_Information").label).toBe("Info needed");
    expect(receiptPresentation("needs-information").label).toBe("Info needed");
    expect(caseLabel({ "needs-wallet": "Wallet" }, "Needs_Wallet")).toBe("Wallet");
    expect(caseLabel({ paid: "Paid" }, "mystery")).toBeUndefined();
  });
});
