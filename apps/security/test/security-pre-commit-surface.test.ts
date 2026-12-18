// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe('scanner pre-commit surface (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("classifies pre-commit hook definitions as install scripts, not plain source", () => {
    expect(surfacesOf(".pre-commit-config.yaml")).toContain("installScripts");
    expect(surfacesOf("tools/.pre-commit-config.yaml")).toContain("installScripts");
    expect(surfacesOf(".pre-commit-hooks.yaml")).toContain("installScripts");
    expect(surfacesOf(".PRE-COMMIT-CONFIG.YAML")).toContain("installScripts");
    expect(surfacesOf("pre-commit-config.yaml")).not.toContain("installScripts");
    expect(surfacesOf("docs/hooks.yaml")).not.toContain("installScripts");
  });
});
