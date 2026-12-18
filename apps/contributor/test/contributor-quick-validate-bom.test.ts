// spec/contributor/skillValidation.md, "Package only a real, bounded, valid skill directory"
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = new URL("../tools/quick_validate.py", import.meta.url).pathname;
const hasYaml = spawnSync("python3", ["-c", "import yaml"]).status === 0;

describe("quick_validate byte order mark", () => {
  it("accepts a SKILL.md saved with a UTF-8 byte order mark", () => {
    if (!hasYaml) return;
    const dir = mkdtempSync(join(tmpdir(), "skill-"));
    writeFileSync(join(dir, "SKILL.md"), "\uFEFF---\nname: demo\ndescription: Demo skill\n---\nBody\n", "utf8");
    const run = spawnSync("python3", [script, dir], { encoding: "utf8" });
    expect(run.status).toBe(0);
    expect(run.stdout).toBe("Skill is valid!\n");
  });
});
