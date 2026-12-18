// spec/contributor/skillValidation.md, "Package only a real, bounded, valid skill directory"
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = new URL("../tools/quick_validate.py", import.meta.url).pathname;
const hasYaml = spawnSync("python3", ["-c", "import yaml"]).status === 0;

function validate(skillMd: string): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "skill-"));
  writeFileSync(join(dir, "SKILL.md"), skillMd);
  const run = spawnSync("python3", [script, dir], { encoding: "utf8" });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

describe("quick_validate frontmatter delimiters", () => {
  it("accepts CRLF line endings and refuses a four-dash closing line", () => {
    if (!hasYaml) return;
    const crlf = "---\r\nname: demo\r\ndescription: Demo skill\r\n---\r\nBody\r\n";
    expect(validate(crlf)).toEqual({ status: 0, output: "Skill is valid!\n" });

    const fourDash = "---\nname: demo\ndescription: Demo skill\n----\nBody\n";
    const refused = validate(fourDash);
    expect(refused.status).toBe(1);
    expect(refused.output).toContain("Invalid frontmatter format");
  });
});
