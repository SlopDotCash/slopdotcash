import { describe, expect, it } from "vitest";
import { findConfigIsolationIssue, type ReviewedConfig } from "./catalog.ts";

function staging(vars: Record<string, string>): ReviewedConfig {
  return {
    path: "apps/fees/wrangler/converter.staging.jsonc",
    app: "fees",
    worker: "converter",
    template: false,
    environment: "Staging",
    file: { name: "converter-staging", workers_dev: false, preview_urls: false, vars },
  };
}

describe("findConfigIsolationIssue staging modes", () => {
  it("reads staging converter and buyback modes in any letter case", () => {
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "Dry_Run", BUYBACK_MODE: "OFF" })])).toBeUndefined();
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "DRY_RUN", BUYBACK_MODE: "Off" })])).toBeUndefined();
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "dry_run", BUYBACK_MODE: "off" })])).toBeUndefined();
  });

  it("still refuses a live converter or an enabled buyback in staging", () => {
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "LIVE", BUYBACK_MODE: "off" })])).toContain("outside dry_run");
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "dry_run", BUYBACK_MODE: "ON" })])).toContain("enables buyback");
    expect(findConfigIsolationIssue([staging({ FEE_CONVERTER_MODE: "dry_run" })])).toContain("enables buyback");
  });
});
