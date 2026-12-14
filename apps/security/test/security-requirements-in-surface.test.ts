// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe("scanner dependency surfaces", () => {
  it("classifies pip-tools requirements inputs as dependencies like the compiled text form", () => {
    expect(surfacesOf("requirements.in")).toContain("dependencies");
    expect(surfacesOf("requirements/base.in")).toContain("dependencies");
    expect(surfacesOf("requirements.txt")).toContain("dependencies");
    expect(surfacesOf("requirements/base.txt")).toContain("dependencies");
  });

  it("does not classify unrelated input files as dependencies", () => {
    expect(surfacesOf("notes.in")).not.toContain("dependencies");
    expect(surfacesOf("src/requirements.py")).not.toContain("dependencies");
  });
});
