import { describe, expect, it } from "vitest";
import { readFlags } from "../../worktrees.ts";

describe("readFlags", () => {
  it("a worktree flag written =false is off", () => {
    const known = { "--apply": "flag", "--days": "value" } as const;
    expect(readFlags(["--apply=false"], known).flags).toEqual({});
    expect(readFlags(["--apply=true"], known).flags).toEqual({ "--apply": true });
    expect(readFlags(["--apply", "--days=3"], known).flags).toEqual({ "--apply": true, "--days": "3" });
    expect(() => readFlags(["--apply=yes"], known)).toThrow("--apply is a flag");
  });
});
