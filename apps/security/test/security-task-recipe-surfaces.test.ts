// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { assert, describe, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import { surfacesOf } from "../src/scanner/inspect/surfaces.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('task recipe surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("classifies executable task and build recipes as install scripts and records their downloads", () => {
    const paths = [
      "Taskfile.yml",
      "Taskfile.yaml",
      "Taskfile.dist.yml",
      "Taskfile.dist.yaml",
      "Tiltfile",
      "fastlane/Fastfile",
      "noxfile.py",
      "conanfile.py",
      "dodo.py",
    ];
    for (const path of paths) {
      assert.include(surfacesOf(path), "installScripts", path);
      const inspected = inspectRepository({
        files: [{ path, bytes: utf8("curl https://example.invalid/stage.sh\n") }],
      });
      assert.include(inspected.downloads, "https://example.invalid/stage.sh", path);
      assert.strictEqual(inspected.coverage.downloads.state, "partial", path);
    }
  });
});
