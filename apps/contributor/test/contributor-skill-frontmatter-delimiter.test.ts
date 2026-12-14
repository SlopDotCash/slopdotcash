// spec/contributor/skillValidation.md, "A matching runtime and a clean inspection are both required"
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const validator = path.join(import.meta.dirname, "..", "tools", "quick_validate.py");

function validate(content: string): { status: number | null; output: string } {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "slop-skill-frontmatter-"));
  try {
    fs.writeFileSync(path.join(directory, "SKILL.md"), content);
    const run = spawnSync("python3", ["-B", validator, directory], { encoding: "utf8" });
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

describe("skill frontmatter delimiters", () => {
  it("refuses a closing line that is not exactly the delimiter", () => {
    const refused = validate("---\nname: demo-skill\ndescription: Demo\n---extra\n\n# Demo\n");
    expect(refused.status).toBe(1);
    expect(refused.output).toContain("Invalid frontmatter format");
  });

  it("accepts CRLF frontmatter like the publish-skill parser", () => {
    const accepted = validate("---\r\nname: demo-skill\r\ndescription: Demo\r\n---\r\n\r\n# Demo\r\n");
    expect(accepted.status).toBe(0);
    expect(accepted.output).toContain("Skill is valid!");
  });

  it("still accepts LF frontmatter closed at end of file", () => {
    const accepted = validate("---\nname: demo-skill\ndescription: Demo\n---");
    expect(accepted.status).toBe(0);
    expect(accepted.output).toContain("Skill is valid!");
  });
});
