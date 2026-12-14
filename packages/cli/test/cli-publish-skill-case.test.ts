// spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"
import { describe, expect, it } from "vitest";
import { publishActionOf, registryAliasOf, skillSelectionOf } from "../src/commands/publishSkill.ts";

const citation = `spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"`

describe("publishSkill arguments", () => {
  it(`reads publish-skill action, skill and registry in any letter case (${citation})`, () => {
    expect(["validate", "Validate", " PACKAGE ", "publish", "deploy", ""].map((value) => publishActionOf(value))).toEqual(["validate", "validate", "package", "publish", undefined, undefined]);
    expect(["all", "SLOP", " Slop-Contributor ", "slop-maintainer", "other", ""].map((value) => skillSelectionOf(value))).toEqual(["all", "slop", "slop-contributor", "slop-maintainer", undefined, undefined]);
    expect(["clawhub", "ClawHub", " SKILLS-SH ", "agentskills", "https://example.com", ""].map((value) => registryAliasOf(value))).toEqual(["clawhub", "clawhub", "skills-sh", "agentskills", undefined, undefined]);
  })
})
