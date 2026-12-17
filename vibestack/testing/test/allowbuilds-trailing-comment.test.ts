import { describe, expect, it } from "vitest";
import { builtDependencyLists } from "../../upgrade.ts";

describe("builtDependencyLists trailing comments", () => {
  it("keeps allowBuilds entries whose value carries a comment", () => {
    const raw = [
      "allowBuilds:",
      "  esbuild: true # needed for install",
      "  sharp: false # no native builds",
      "  plain: true",
      "",
    ].join("\n");
    const out = builtDependencyLists(raw);
    expect(out).toContain("onlyBuiltDependencies:");
    expect(out).toContain("- esbuild");
    expect(out).toContain("- plain");
    expect(out).toContain("ignoredBuiltDependencies:");
    expect(out).toContain("- sharp");
    expect(out).not.toContain("allowBuilds:");
  });
});
