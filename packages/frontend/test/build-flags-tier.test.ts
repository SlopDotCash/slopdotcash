// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFlags } from "../src/platform/environment.ts";

describe("buildFlags tier", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("names no tier for a blank environment value", () => {
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", "  ");
    expect(buildFlags().tier).toBeUndefined();
  });
  it("reads a padded tier as the tier it names", () => {
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", " production ");
    expect(buildFlags().tier).toBe("production");
  });
});
