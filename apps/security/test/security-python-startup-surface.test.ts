// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe('scanner Python startup surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("classifies Python files that run on interpreter or pytest startup as install scripts", () => {
    for (const path of ["conftest.py", "tests/conftest.py", "sitecustomize.py", "src/usercustomize.py", "tests/CONFTEST.PY"]) {
      expect(surfacesOf(path)).toContain("installScripts");
      expect(surfacesOf(path)).toContain("source");
    }
    expect(surfacesOf("tests/test_app.py")).not.toContain("installScripts");
    expect(surfacesOf("myconftest.py")).not.toContain("installScripts");
  });
});
