import { describe, expect, it } from "vitest";
import { withOurLines } from "../../skill-links.ts";

describe("withOurLines", () => {
  it("places the hook lines once even when the marker is mentioned twice", () => {
    const text = "#!/bin/sh\n# vibestack-worktrees-hook\n# see vibestack-worktrees-hook\necho hi\n";
    const out = withOurLines(text, ["# vibestack-worktrees-hook", "run-hook"]);
    expect(out?.match(/run-hook/g)).toHaveLength(1);
    expect(out).toContain("echo hi");
  });
});
