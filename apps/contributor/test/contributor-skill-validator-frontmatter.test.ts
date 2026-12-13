// spec/contributor/skillValidation.md, "A matching runtime and a clean inspection are both required"
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const validator = fileURLToPath(new URL("../tools/quick_validate.py", import.meta.url));
const python = process.env.SLOP_PYTHON ?? "python3";
const yamlAvailable = spawnSync(python, ["-c", "import yaml"], { encoding: "utf8" }).status === 0;

function validate(content: string): { status: number | null; output: string } {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-skill-validator-"));
  try {
    fs.writeFileSync(path.join(scratch, "SKILL.md"), content);
    const result = spawnSync(python, ["-B", validator, scratch], { encoding: "utf8" });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

describe.skipIf(!yamlAvailable)("skill validator frontmatter", () => {
  it("accepts a UTF-8 BOM before the frontmatter, as publish-skill does", () => {
    const result = validate("\uFEFF---\nname: my-skill\ndescription: \"Valid skill\"\n---\n\n# Hi\n");
    expect(result.output).toContain("Skill is valid!");
    expect(result.status).toBe(0);
  });

  it("refuses duplicate frontmatter keys instead of taking the last value", () => {
    const result = validate("---\nname: first-name\nname: second-name\ndescription: \"Valid skill\"\n---\n");
    expect(result.status).toBe(1);
    expect(result.output).toContain("Duplicate key in SKILL.md frontmatter: name");
  });

  it("refuses duplicate keys inside the metadata mapping", () => {
    const result = validate("---\nname: my-skill\ndescription: \"Valid skill\"\nmetadata:\n  author: one\n  author: two\n---\n");
    expect(result.status).toBe(1);
    expect(result.output).toContain("Duplicate key in SKILL.md frontmatter: author");
  });

  it("refuses a closing delimiter that is not exactly ---", () => {
    const result = validate("---\nname: my-skill\ndescription: \"Valid skill\"\n---x\n");
    expect(result.status).toBe(1);
    expect(result.output).toContain("Invalid frontmatter format");
  });

  it("still accepts CRLF frontmatter and a closing delimiter at EOF", () => {
    expect(validate("---\r\nname: my-skill\r\ndescription: \"Valid skill\"\r\n---\r\n").status).toBe(0);
    expect(validate("---\nname: my-skill\ndescription: \"Valid skill\"\n---").status).toBe(0);
  });
});
