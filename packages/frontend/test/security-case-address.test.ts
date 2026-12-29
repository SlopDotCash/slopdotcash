// spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"
import { describe, expect, it } from "vitest";
import { caseAddress } from "../src/screens/security/cases/labels.ts";

describe("security case address", () => {
  it("keeps the fragment and other parameters beside the case (spec/frontend/navigation.md, \"Every existing product route is one Page and only private destinations need an account\")", () => {
    expect(caseAddress(true, "?points=1", "#notifications", "sc_12345678")).toBe("/inbox?points=1&case=sc_12345678#notifications");
    expect(caseAddress(false, "?case=sc_old&points=1", "#security-link", null)).toBe("/security?points=1#security-link");
    expect(caseAddress(false, "", "", "sc_12345678")).toBe("/security?case=sc_12345678");
  });
});
