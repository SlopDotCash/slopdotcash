// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const elf = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('opaque classified files in coverage (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("counts a classified opaque file under its surfaces and records an opaque lockfile", () => {
    const inspection = inspectRepository({
      files: [
        { path: "package.json", bytes: elf },
        { path: "package-lock.json", bytes: elf },
      ],
    });
    expect(inspection.classifications).toEqual([
      { path: "package-lock.json", surfaces: ["dependencies", "source"] },
      { path: "package.json", surfaces: ["manifests", "source"] },
    ]);
    expect(inspection.coverage.manifests.items).toBe(1);
    expect(inspection.coverage.dependencies.items).toBe(1);
    expect(inspection.coverage.source.items).toBe(2);
    expect(inspection.coverage.downloads.items).toBe(2);
    expect(inspection.artifacts).toHaveLength(2);
    expect(inspection.dependencyLocks).toEqual([{ path: "package-lock.json", sha256: expect.stringMatching(/^[0-9a-f]{64}$/u) }]);
  });
});
