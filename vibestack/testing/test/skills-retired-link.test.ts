import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { linkProjectAgents } from "../../skill-links.ts";

const dirs: string[] = [];

afterAll(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("linkProjectAgents", () => {
  it("removes a per-skill link whose skill no longer has a SKILL.md", () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-skills-retired-"));
    dirs.push(project);
    fs.mkdirSync(path.join(project, ".agents/skills/kept"), { recursive: true });
    fs.writeFileSync(path.join(project, ".agents/skills/kept/SKILL.md"), "# kept\n");
    fs.mkdirSync(path.join(project, ".agents/skills/retired"), { recursive: true });
    const destination = path.join(project, ".claude/skills");
    fs.mkdirSync(destination, { recursive: true });
    fs.symlinkSync("../../.agents/skills/retired", path.join(destination, "retired"), "dir");

    linkProjectAgents(project, () => {});

    expect(fs.lstatSync(path.join(destination, "retired"), { throwIfNoEntry: false })).toBeUndefined();
    expect(fs.existsSync(path.join(destination, "kept/SKILL.md"))).toBe(true);
  });
});
