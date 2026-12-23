// spec/frontend/navigation.md, "Every existing product route is one Page and only private destinations need an account"
import { describe, expect, it } from "vitest";
import { signInPurpose, signInPurposes } from "../src/app/pages.ts";

describe("sign-in purpose recording spelling", () => {
  it("names a padded private page the same as an ordinary one", () => {
    expect(signInPurpose(" security_cases ")).toBe(signInPurposes.SecurityCases);
    expect(signInPurpose("Manage-Project")).toBe(signInPurposes.ManageProject);
    expect(signInPurpose("MANAGE PROJECT")).toBe("Maintainers only");
  });

  it("still names an ordinary page as before", () => {
    expect(signInPurpose("SecurityCases")).toBe("Sign in to see your security cases.");
    expect(signInPurpose("Home")).toBeUndefined();
    expect(signInPurpose("")).toBeUndefined();
  });
});
