// spec: spec/frontend/registry.md, "A failed live registry read installs the last published registry labelled stale with its sync time, and both failing shows the error"
import { describe, expect, it } from "vitest";
import { findHistoricalProject, findProject, isHistoricalProjectId, type RegistryBoot } from "../src/reads/registry.vibe";

const boot = {
  freshness: undefined,
  error: undefined,
  projects: [
    { id: "OldProject", slug: "old-slug", listingTier: "retired", reward: {} },
    { id: "LiveProject", slug: "live", reward: {} },
  ],
} as unknown as RegistryBoot;

describe("registry project lookup", () => {
  it("resolves a retired project by id or slug in another case", () => {
    expect(findHistoricalProject(boot, " OLDPROJECT ")?.id).toBe("OldProject");
    expect(findHistoricalProject(boot, "Old-Slug")?.id).toBe("OldProject");
    expect(findProject(boot, "LIVEPROJECT")?.id).toBe("LiveProject");
    expect(isHistoricalProjectId(boot, "ELIZA")).toBe(true);
  });

  it("still resolves exact names and refuses unknown ones", () => {
    expect(findHistoricalProject(boot, "OldProject")?.id).toBe("OldProject");
    expect(findHistoricalProject(boot, "missing")).toBeUndefined();
    expect(isHistoricalProjectId(boot, "missing")).toBe(false);
  });
});
