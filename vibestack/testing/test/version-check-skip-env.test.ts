import { describe, expect, it } from "vitest";
import { shouldSkipVersionCheck } from "../../version-check.ts";

describe("version check environment switches", () => {
  it("honors true in any case, not only 1", () => {
    expect(shouldSkipVersionCheck({ VIBESTACK_OFFLINE: "true" })).toBe(true);
    expect(shouldSkipVersionCheck({ VIBESTACK_SKIP_VERSION_CHECK: "True" })).toBe(true);
    expect(shouldSkipVersionCheck({ VIBESTACK_OFFLINE: "1" })).toBe(true);
    expect(shouldSkipVersionCheck({ CI: "True" })).toBe(true);
    expect(shouldSkipVersionCheck({ GITHUB_ACTIONS: "TRUE" })).toBe(true);
  });

  it("lets an explicit check request and a latest override win in CI", () => {
    expect(shouldSkipVersionCheck({ CI: "true", VIBESTACK_CHECK_VERSION: "true" })).toBe(false);
    expect(shouldSkipVersionCheck({ CI: "true", VIBESTACK_LATEST_VERSION: "0.3.8" })).toBe(false);
    expect(shouldSkipVersionCheck({ CI: "false" })).toBe(false);
    expect(shouldSkipVersionCheck({})).toBe(false);
  });
});
