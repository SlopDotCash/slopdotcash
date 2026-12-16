import { describe, expect, it } from "vitest";
import { placeOurHook } from "../../skill-links.ts";

describe("placeOurHook", () => {
  it("placing our hook does not change the matcher of the other hooks in its group", () => {
    const fresh = { matcher: "Edit|Write", hooks: [{ type: "command", command: "vibestack-hook worktrees hook pre-tool" }] };
    const items = [{ matcher: "Bash", hooks: [{ type: "command", command: "vibestack-hook old" }, { type: "command", command: "echo hi" }] }];
    expect(placeOurHook(items, fresh)).toEqual([
      { matcher: "Bash", hooks: [{ type: "command", command: "echo hi" }] },
      fresh,
    ]);
    const alone = [{ matcher: "Bash", hooks: [{ type: "command", command: "vibestack-hook old" }] }];
    expect(placeOurHook(alone, fresh)).toEqual([fresh]);
  });
});
