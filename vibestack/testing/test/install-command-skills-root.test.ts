import { describe, expect, it } from "vitest";
import { createInstallCommand } from "../../../src/lib/install-command.ts";

const options = { skillName: "demo", skillRepositoryPath: "skills/demo" };

describe("createInstallCommand skills root", () => {
  it("accepts the expansion shapes the guide renderer passes", () => {
    for (const root of ["${HOME}/.agents/skills", "${CLAUDE_CONFIG_DIR:-${HOME}/.claude}/skills", "/opt/skills"]) {
      expect(createInstallCommand("https://slop.cash", root, options)).toContain(`SKILLS_ROOT="${root}"`);
    }
  });

  it("refuses a root that would execute or expand in the install shell", () => {
    for (const root of ["$(echo INJECTED)/skills", "`echo INJECTED`/skills", '$HOME/skills', '/tmp/my "quoted"/skills', "${HOME}/skills;echo INJECTED", "${X:-$(echo INJECTED)}/skills", "${X:-`echo INJECTED`}/skills", "${X:-$HOME}/skills"]) {
      expect(() => createInstallCommand("https://slop.cash", root, options)).toThrow(/skills root/);
    }
  });
});
