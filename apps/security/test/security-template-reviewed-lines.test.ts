import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { assert, describe, it } from "@effect/vitest";
import { templatePrefix } from "../src/admission/result.ts";
import { inspectRepository } from "../src/scanner/inspect/inspection.ts";
import type { ScanInputFile } from "../src/scanner/inspect/model.ts";

const root = join(import.meta.dirname, "../../..");
const exporter = "skills/project-contributor-template/scripts/session-export.mjs";

function template(): ScanInputFile[] {
  return ["skills/project-contributor-template", "skills/project-reviewer-template"].flatMap((directory) =>
    readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((file) => ({ path: `${templatePrefix}/${relative(root, file)}`, bytes: readFileSync(file), templateInput: true as const })),
  );
}

function found(files: ReadonlyArray<ScanInputFile>) {
  const { checks, findings } = inspectRepository({ files });
  return {
    flagged: Object.entries(checks).flatMap(([threat, state]) => (state === "flagged" ? [threat] : [])),
    findings: findings.map((finding) => [finding.category, finding.severity, finding.path]),
  };
}

const three = (path: string) => [
  ["credential-theft", "high", path],
  ["credential-theft", "medium", path],
  ["unsafe-execution", "medium", path],
];

describe('Reviewed lines of Slop\'s skill template (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("leaves every check passed for the template as committed", () => {
    const files = template();
    assert.isTrue(files.some((file) => file.path === `${templatePrefix}/${exporter}`));
    assert.deepStrictEqual(found(files), { flagged: [], findings: [] });
  });

  it("leaves every check passed for the reviewed template file with CRLF line endings", () => {
    const text = readFileSync(join(root, exporter), "utf8");
    const path = `${templatePrefix}/${exporter}`;
    const bytes = Buffer.from(text.replaceAll("\n", "\r\n"));
    assert.deepStrictEqual(found([{ path, bytes, templateInput: true }]), { flagged: [], findings: [] });
  });

  it("flags the same lines in a repository file, also one placed under the template prefix", () => {
    const bytes = readFileSync(join(root, exporter));
    assert.deepStrictEqual(found([{ path: exporter, bytes }]).findings, three(exporter));
    assert.deepStrictEqual(found([{ path: `${templatePrefix}/${exporter}`, bytes }]).findings, three(`${templatePrefix}/${exporter}`));
  });

  it("flags the same lines in another template file and any new line in the reviewed one", () => {
    const text = readFileSync(join(root, exporter), "utf8");
    const other = `${templatePrefix}/skills/project-contributor-template/scripts/other.mjs`;
    const path = `${templatePrefix}/${exporter}`;
    const read = 'readFileSync(join(home, ".git-credentials"));\n';
    assert.deepStrictEqual(found([{ path: other, bytes: Buffer.from(text), templateInput: true }]).findings, three(other));
    assert.deepStrictEqual(found([{ path, bytes: Buffer.from(`${text}${read}execSync("true");\n`), templateInput: true }]), {
      flagged: ["credential-theft", "unsafe-execution"],
      findings: [["credential-theft", "high", path], ["unsafe-execution", "medium", path]],
    });
  });
});
