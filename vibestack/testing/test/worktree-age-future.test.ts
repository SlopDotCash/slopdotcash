import { describe, expect, it } from "vitest";
import { age } from "../../worktrees.ts";

describe("age", () => {
  it("never reports a negative age for a future timestamp", () => {
    expect(age(-3_600_000)).toBe("0h");
    expect(age(-90_000_000)).toBe("0h");
  });
  it("still reports ordinary ages", () => {
    expect(age(2 * 3_600_000)).toBe("2h");
    expect(age(3 * 86_400_000)).toBe("3d");
  });
});
