import { describe, expect, it } from "vitest";
import { formatUpgradeResult } from "../../upgrade.ts";

const base = {
  toVersion: "1.2.3", dryRun: false, bumped: [], added: [], updated: [],
  removed: [], conflicts: [], pinned: [], linked: [],
};

describe("upgrade result", () => {
  it("does not call an upgrade that only linked files already up to date", () => {
    const linkedOnly = formatUpgradeResult({ ...base, linked: [".claude/skills"] });
    expect(linkedOnly).toContain("linked (1): .claude/skills");
    expect(linkedOnly).not.toContain("everything is already up to date");
    expect(formatUpgradeResult(base)).toContain("everything is already up to date");
  });
});
