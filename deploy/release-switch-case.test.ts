import { describe, expect, it } from "vitest";
import { isServiceReleaseEnabled } from "./catalog.ts";

describe("isServiceReleaseEnabled", () => {
  it("reads a release switch in any letter case", () => {
    expect(isServiceReleaseEnabled("Slopbot", "Production", { SLOPBOT_RELEASE: "enabled" })).toBe(true);
    expect(isServiceReleaseEnabled("Slopbot", "Production", { SLOPBOT_RELEASE: "ENABLED" })).toBe(true);
    expect(isServiceReleaseEnabled("Notify", "Staging", { SLOP_NOTIFY_STAGING_RELEASE: " Enabled " })).toBe(true);
    expect(isServiceReleaseEnabled("FeeConverter", "Production", { SLOP_FEE_CONVERTER_RELEASE: "Enabled" })).toBe(true);
    expect(isServiceReleaseEnabled("VettingBackup", "Production", { SLOP_VETTING_BACKUP_RELEASE: "ENABLED" })).toBe(true);
    expect(isServiceReleaseEnabled("VettingRetention", "Staging", { SLOP_VETTING_RETENTION_RELEASE: "ENABLED" })).toBe(true);
  });

  it("keeps a disabled, absent or other switch off", () => {
    expect(isServiceReleaseEnabled("Slopbot", "Production", { SLOPBOT_RELEASE: "disabled" })).toBe(false);
    expect(isServiceReleaseEnabled("Slopbot", "Production", {})).toBe(false);
    expect(isServiceReleaseEnabled("Notify", "Production", { SLOP_NOTIFY_RELEASE: "on" })).toBe(false);
    expect(isServiceReleaseEnabled("Slopbot", "Staging", { SLOPBOT_RELEASE: "ENABLED" })).toBe(false);
  });
});
