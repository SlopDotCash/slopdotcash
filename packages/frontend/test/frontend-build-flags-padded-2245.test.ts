// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildFlags } from "../src/platform/environment.ts";
describe("deployment flags recorded padded", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("still boots as that tier with the local backend on", () => {
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", " staging ");
    vi.stubEnv("VITE_SLOP_LOCAL_BACKEND", " 1 ");
    expect(buildFlags()).toMatchObject({ tier: "staging", localBackend: true });
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", "\tproduction\n");
    expect(buildFlags()).toMatchObject({ tier: "production", localBackend: true });
  });
  it("still reads an ordinary or unknown flag exactly as before", () => {
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", "production");
    vi.stubEnv("VITE_SLOP_LOCAL_BACKEND", "1");
    expect(buildFlags()).toMatchObject({ tier: "production", localBackend: true });
    vi.stubEnv("VITE_SLOP_ENVIRONMENT", "preview");
    vi.stubEnv("VITE_SLOP_LOCAL_BACKEND", "0");
    expect(buildFlags()).toMatchObject({ tier: "preview", localBackend: false });
    vi.stubEnv("VITE_SLOP_LOCAL_BACKEND", "yes");
    expect(buildFlags().localBackend).toBe(false);
  });
});
