import { describe, expect, it } from "vitest";
import { assetCacheIssue, securityHeaderIssue } from "../src/release/evidence/capture.vibe";

// The exact spellings apps/app/public/_headers serves.
const production = {
  "content-security-policy": "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
};

describe("evidence header directives", () => {
  it("accepts the production header set and cache-control", () => {
    expect(securityHeaderIssue(production)).toBeUndefined();
    expect(assetCacheIssue("public, max-age=31536000, immutable")).toBeUndefined();
  });

  it("refuses suffixed lookalikes that carry no such directive", () => {
    expect(securityHeaderIssue({ ...production, "x-content-type-options": "nosniffx" })).toContain("x-content-type-options");
    expect(securityHeaderIssue({ ...production, "referrer-policy": "strict-origin-when-cross-originx" })).toContain("referrer-policy");
    expect(securityHeaderIssue({ ...production, "strict-transport-security": "max-age=315360000; includeSubDomains" })).toContain("strict-transport-security");
    expect(securityHeaderIssue({ ...production, "content-security-policy": "default-src 'selfx'; object-src 'none'; frame-ancestors 'none'; upgrade-insecure-requests" })).toContain("content-security-policy");
    expect(assetCacheIssue("publicx, max-age=315360000, immutablex, no-store")).toContain("public");
    expect(assetCacheIssue("public, max-age=315360000, immutable")).toContain("max-age=31536000");
  });
});
