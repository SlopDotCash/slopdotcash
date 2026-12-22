// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import { canPay, eventActor, eventLabel, receiptPresentation, recoveryStep, relatedPartyPresentation, severityPresentation, submissionPresentation } from "../src/screens/security/cases/labels.ts";

describe("security label recording spelling", () => {
  it("shows a padded security label the same as an ordinary one", () => {
    expect(receiptPresentation(" Confirmed ")).toEqual(receiptPresentation("confirmed"));
    expect(submissionPresentation({ submissionState: " Verified ", receivedAtSource: " Slop-Received " } as never).label).toBe("Slop received");
    expect(relatedPartyPresentation(" Approved ").label).toBe("Approved");
    expect(severityPresentation(" Critical ").tone).toBe("Negative");
    expect(eventLabel(" Submit ")).toBe("Submitted");
    expect(eventActor(" Submit ")).toBe("Reporter");
    expect(recoveryStep(" Wallet-Required ")).toEqual(recoveryStep("wallet-required"));
    expect(canPay({ viewerRoles: [" Financial "] } as never)).toBe(true);
  });

  it("still shows an ordinary security label as before", () => {
    expect(receiptPresentation("received").label).toBe("Received");
    expect(eventActor("triage")).toBe("Program team");
    expect(canPay({ viewerRoles: ["reporter"] } as never)).toBe(false);
  });
});
