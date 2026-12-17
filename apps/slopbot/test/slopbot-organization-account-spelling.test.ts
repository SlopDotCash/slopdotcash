import { describe, expect, it } from "vitest";
import { accountKindOf } from "../src/marketplace/manifest.ts";
describe("organization account spelling", () => {
  it("an organization account reads through case and surrounding space", () => {
    expect(accountKindOf("organization")).toBe("OrgAccount");
    expect(accountKindOf(" Organization ")).toBe("OrgAccount");
    expect(accountKindOf("User")).toBe("UserAccount");
  });
});
