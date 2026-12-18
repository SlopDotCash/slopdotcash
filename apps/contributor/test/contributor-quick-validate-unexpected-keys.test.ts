// spec/contributor/skillValidation.md, "Package only a real, bounded, valid skill directory"
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = new URL("../tools/quick_validate.py", import.meta.url).pathname;
const hasYaml = spawnSync("python3", ["-c", "import yaml"]).status === 0;

describe("quick_validate unexpected keys", () => {
  it("names mixed-type YAML keys instead of crashing while sorting them", () => {
    if (!hasYaml) return;
    const dir = mkdtempSync(join(tmpdir(), "skill-"));
    writeFileSync(join(dir, "SKILL.md"), "---\nname: demo\ndescription: Demo skill\n1: numeric\nextra: text\n---\nBody\n");
    const run = spawnSync("python3", [script, dir], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("Unexpected key(s) in SKILL.md frontmatter: 1, extra");
    expect(run.stderr).not.toContain("Traceback");
  });
});
