// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe('scanner CI workflow surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("counts CI workflow definitions as install scripts", () => {
    for (const path of [
      ".github/workflows/ci.yml",
      ".github/workflows/release.yaml",
      "packages/app/.github/workflows/test.yml",
      ".circleci/config.yml",
      ".gitlab-ci.yml",
      "azure-pipelines.yml",
      "bitbucket-pipelines.yml",
    ]) {
      expect(surfacesOf(path)).toContain("installScripts");
    }
    expect(surfacesOf(".github/workflows/README.md")).not.toContain("installScripts");
    expect(surfacesOf("docs/workflows/ci.yml")).not.toContain("installScripts");
    expect(surfacesOf("src/config.yml")).not.toContain("installScripts");
  });
});
