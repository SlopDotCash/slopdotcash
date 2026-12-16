import { existsSync, lstatSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { linkProjectAgents } from "../../skill-links.ts";

describe("linkProjectAgents", () => {
  it("links a skill that is itself a symlink to a directory", () => {
    const root = mkdtempSync(path.join(tmpdir(), "vibe-skills-"));
    const project = path.join(root, "project");
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(path.join(elsewhere, "linked-skill"), { recursive: true });
    writeFileSync(path.join(elsewhere, "linked-skill", "SKILL.md"), "# linked\n");
    mkdirSync(path.join(project, ".agents", "skills"), { recursive: true });
    symlinkSync(path.join(elsewhere, "linked-skill"), path.join(project, ".agents", "skills", "linked-skill"), "dir");
    mkdirSync(path.join(project, ".claude", "skills"), { recursive: true });
    linkProjectAgents(project);
    const dest = path.join(project, ".claude", "skills", "linked-skill");
    expect(existsSync(dest)).toBe(true);
    expect(lstatSync(dest).isSymbolicLink()).toBe(true);
  });
});
