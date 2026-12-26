// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { startsByItself, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

// GitLab runs the repository-root .gitlab-ci.yml as a pipeline on push,
// with no person starting it, so it belongs on the installScripts surface
// like the Jenkinsfile recipe already listed there. Nested, renamed, or
// .yaml lookalikes are not GitLab's default pipeline file and stay source.
describe('scanner gitlab ci surface (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists the root gitlab ci yaml as an install script that starts by itself", () => {
    expect(surfacesOf(".gitlab-ci.yml")).toContain("installScripts");
    expect(startsByItself(".gitlab-ci.yml")).toBe(true);
    expect(surfacesOf("sub/.gitlab-ci.yml")).not.toContain("installScripts");
    expect(surfacesOf(".gitlab-ci.yaml")).not.toContain("installScripts");
    expect(surfacesOf(".gitlab-ci.yml.bak")).not.toContain("installScripts");
    expect(surfacesOf("docs/gitlab-ci.yml")).not.toContain("installScripts");
    expect(startsByItself("docs/gitlab-ci.yml")).toBe(false);
  });
});
