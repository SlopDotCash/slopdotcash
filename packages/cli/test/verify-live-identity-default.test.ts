import { describe, expect, test } from "vitest";
import { defaultIdentityUrl, normalizeOrigin } from "../src/commands/verifyLive.ts";

const production = { siteUrl: "https://slop.cash", identityUrl: "https://identity.slop.cash" };

describe("verify-live default identity origin", () => {
  test("keeps the stage identity probe when --url spells the stage site origin", () => {
    for (const spelling of ["https://slop.cash", "https://slop.cash/", "HTTPS://SLOP.CASH"]) {
      const siteUrl = normalizeOrigin(spelling);
      expect(siteUrl).toBe("https://slop.cash");
      expect(defaultIdentityUrl(siteUrl ?? "", production)).toBe("https://identity.slop.cash");
    }
  });

  test("still skips the stage identity probe for a different site origin", () => {
    expect(defaultIdentityUrl("https://dev.example", production)).toBeUndefined();
    expect(defaultIdentityUrl("https://staging.slop.cash", production)).toBeUndefined();
  });

  test("names no identity origin when the stage has no defaults", () => {
    expect(defaultIdentityUrl("https://slop.cash", {})).toBeUndefined();
  });
});
