// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { startsByItself, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

// Azure Pipelines runs the repository-root azure-pipelines.yml as a pipeline
// on push, with no person starting it, so it belongs on the installScripts
// surface like the Jenkinsfile recipe already listed there. Nested, renamed,
// or .yaml lookalikes are not Azure's default pipeline file and stay source.
describe('scanner azure pipelines surface (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists the root azure pipelines yaml as an install script that starts by itself", () => {
    expect(surfacesOf("azure-pipelines.yml")).toContain("installScripts");
    expect(startsByItself("azure-pipelines.yml")).toBe(true);
    expect(surfacesOf("sub/azure-pipelines.yml")).not.toContain("installScripts");
    expect(surfacesOf("azure-pipelines.yaml")).not.toContain("installScripts");
    expect(surfacesOf("azure-pipelines.yml.bak")).not.toContain("installScripts");
    expect(surfacesOf("docs/azure-pipelines.yml")).not.toContain("installScripts");
    expect(startsByItself("docs/azure-pipelines.yml")).toBe(false);
  });
});
