// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import { eventLabel, receiptPresentation, relatedPartyPresentation } from "../src/screens/security/cases/labels.ts";

describe("security case labels", () => {
  it("reads a case state recorded in another case as its label", () => {
    expect(receiptPresentation(" Confirmed ")).toEqual({ tone: "Positive", icon: "Dot", label: "Confirmed" });
    expect(eventLabel(" Triage ")).toBe("Triage");
    expect(relatedPartyPresentation(" Approved ")).toEqual({ tone: "Positive", icon: "Dot", label: "Approved" });
  });
});
