// spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"; spec/cards/charges.md, "Consent is written before Stripe is asked, and only the author of a standing ask may save a card"
import { describe, expect, it } from "vitest";
import { consentGiven, consentKey } from "../src/screens/cards/terms.ts";

describe("card consent", () => {
  it("does not carry a ticked consent to another pull request or another asked amount", () => {
    const agreedFor = consentKey("owner/repo", 7, 500);
    expect(consentGiven(agreedFor, "owner/repo", 7, 500)).toBe(true);
    expect(consentGiven(agreedFor, "owner/repo", 8, 500)).toBe(false);
    expect(consentGiven(agreedFor, "owner/other", 7, 500)).toBe(false);
    expect(consentGiven(agreedFor, "owner/repo", 7, 2500)).toBe(false);
    expect(consentGiven(null, "owner/repo", 7, 500)).toBe(false);
  });
});
