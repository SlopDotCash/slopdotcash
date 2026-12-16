// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

describe('scanner install-script surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("counts install, setup and bootstrap scripts in cjs, ts, bash and zsh as install scripts", () => {
    for (const path of ["setup.cjs", "scripts/install.ts", "bootstrap.bash", "tools/setup-prod.zsh", "install.sh", "setup.mjs"]) {
      expect(surfacesOf(path)).toContain("installScripts");
    }
    expect(surfacesOf("src/helper.cjs")).not.toContain("installScripts");
    expect(surfacesOf("src/setup-notes.md")).not.toContain("installScripts");
  });
});
