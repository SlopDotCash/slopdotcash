import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { linkProjectAgents } from "../../skill-links.ts";

const dirs: string[] = [];
const temp = (prefix: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};

afterAll(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("linkProjectAgents", () => {
  it("links skills from a .agents/skills that is a symlink to a directory", () => {
    const project = temp("vibestack-skills-project-");
    const shared = temp("vibestack-skills-shared-");
    fs.mkdirSync(path.join(shared, "myskill"), { recursive: true });
    fs.writeFileSync(path.join(shared, "myskill/SKILL.md"), "# mine\n");
    fs.mkdirSync(path.join(project, ".agents"), { recursive: true });
    fs.symlinkSync(shared, path.join(project, ".agents/skills"), "dir");
    fs.writeFileSync(path.join(project, "AGENTS.md"), "# agents\n");

    const linked = linkProjectAgents(project, () => {});
    expect(linked).toContain(".claude/skills");
    expect(fs.existsSync(path.join(project, ".claude/skills/myskill/SKILL.md"))).toBe(true);
  });
});
