// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"; spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const payload = [0x00, 0x01, 0x02, 0x03, 0xff, 0xfe];

describe('Mach-O artifact quarantine (spec/security/admission.md, "Risky artifacts run in an isolated sandbox without network or secrets")', () => {
  it("quarantines every Mach-O magic instead of leaving the file as undecodable source", () => {
    const magics: ReadonlyArray<readonly [string, ReadonlyArray<number>]> = [
      ["src/magic32.ts", [0xfe, 0xed, 0xfa, 0xce]],
      ["src/cigam32.ts", [0xce, 0xfa, 0xed, 0xfe]],
      ["src/fat-cigam.ts", [0xbe, 0xba, 0xfe, 0xca]],
      ["src/fat64.ts", [0xca, 0xfe, 0xba, 0xbf]],
      ["src/fat64-cigam.ts", [0xbf, 0xba, 0xfe, 0xca]],
    ];
    const inspection = inspectRepository({
      files: magics.map(([path, magic]) => ({ path, bytes: new Uint8Array([...magic, ...payload]) })),
    });
    expect(inspection.artifacts.map((artifact) => [artifact.path, artifact.type, artifact.state])).toEqual(
      [...magics].sort(([left], [right]) => (left < right ? -1 : 1)).map(([path]) => [path, "binary", "quarantined"]),
    );
    expect(inspection.coverage.source.state).toBe("complete");
    expect(inspection.visibilityGaps).toEqual([]);
  });

  it("does not quarantine a near-miss magic", () => {
    const inspection = inspectRepository({
      files: [{ path: "src/near.ts", bytes: new Uint8Array([0xca, 0xfe, 0xba, 0xb0, ...payload]) }],
    });
    expect(inspection.artifacts).toEqual([]);
    expect(inspection.visibilityGaps).toEqual(["Undecodable executable content at src/near.ts"]);
  });
});
