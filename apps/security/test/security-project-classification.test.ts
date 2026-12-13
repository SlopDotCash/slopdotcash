// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('project classification surfaces (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("records installScripts in the classification of a Maven project and other project-bearing files", () => {
    const project = utf8("<project><modelVersion>4</modelVersion></project>");
    const inspection = inspectRepository({
      files: [
        { path: "pom.xml", bytes: project },
        { path: "README.md", bytes: project },
        { path: "src/a.ts", bytes: project },
      ],
    });
    const classifications = Object.fromEntries(inspection.classifications.map((row) => [row.path, row.surfaces]));

    expect(classifications).toEqual({
      "README.md": ["agentInstructions", "installScripts", "source"],
      "pom.xml": ["installScripts", "manifests", "source"],
      "src/a.ts": ["installScripts", "source"],
    });
    expect(inspection.coverage.installScripts.items).toBe(3);
    expect(inspection.coverage.manifests.items).toBe(1);
    expect(inspection.coverage.agentInstructions.items).toBe(1);
    expect(inspection.coverage.source.items).toBe(3);
  });
});
