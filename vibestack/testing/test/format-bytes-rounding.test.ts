import { describe, expect, it } from "vitest";
import { formatBytes } from "../../worktrees.ts";

describe("formatBytes", () => {
  it("a size that rounds to 1024 of a unit is shown in the next unit", () => {
    expect(formatBytes(1024 * 1024 - 1)).toBe("1.0 MB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1023)).toBe("1023 B");
  });
});
