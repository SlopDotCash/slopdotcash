// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { startsByItself, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

// GitHub runs every .yml/.yaml file directly under the repository-root
// .github/workflows directory on its triggers, with no person starting it,
// so those files belong on the installScripts surface like other recipes
// that execute by themselves. Nested, non-YAML, or non-root lookalikes do
// not run and stay plain source.
describe('scanner workflow surface (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists root workflow yaml as install scripts that start by themselves", () => {
    expect(surfacesOf(".github/workflows/ci.yml")).toContain("installScripts");
    expect(surfacesOf(".github/workflows/release.yaml")).toContain("installScripts");
    expect(startsByItself(".github/workflows/ci.yml")).toBe(true);
    expect(surfacesOf("sub/.github/workflows/ci.yml")).not.toContain("installScripts");
    expect(surfacesOf(".github/workflows/nested/ci.yml")).not.toContain("installScripts");
    expect(surfacesOf(".github/workflows/ci.txt")).not.toContain("installScripts");
    expect(surfacesOf(".github/dependabot.yml")).not.toContain("installScripts");
    expect(startsByItself(".github/dependabot.yml")).toBe(false);
  });
});
