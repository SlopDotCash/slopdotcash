// spec/slopbot/marketplace.md, "Paid organization plans require 100 active Marketplace installs and free plans cover public repositories only"
import { describe, expect, it } from "vitest";
import { accountKindOf } from "../src/marketplace/manifest.ts";

describe("marketplace account kind", () => {
  it("reads an organization account type in any case", () => {
    expect(accountKindOf("Organization")).toBe("OrgAccount");
    expect(accountKindOf("organization")).toBe("OrgAccount");
    expect(accountKindOf("ORGANIZATION")).toBe("OrgAccount");
    expect(accountKindOf("User")).toBe("UserAccount");
  });
});
